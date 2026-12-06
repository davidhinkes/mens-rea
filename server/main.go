// Command mens-rea serves the game and stands between the browser and the Claude API.
//
// The browser never sees the API key. It sends a request naming a tier ("quick",
// "default", "complex"); the server picks the model, caps max_tokens, adds the key,
// and streams Anthropic's server-sent events straight back. Tool calls still run in the
// browser (the engine lives there): the client loops, the server proxies one round at a time.
//
// Environment:
//
//	ANTHROPIC_API_KEY   required for AI play (without it the game runs in offline mode)
//	PORT                default 8080
//	STATIC_DIR          built game files, default ./dist
//	DATA_DIR            save files, default ./data
//	ACCESS_CODE         optional; when set, every /api call must send it (X-Access-Code)
//	MODEL_QUICK         default claude-haiku-5-5
//	MODEL_DEFAULT       default claude-sonnet-5-5
//	MODEL_COMPLEX       default claude-sonnet-5-5
//	DAILY_REQUEST_LIMIT default 3000 Claude calls per day across all players
//	ANTHROPIC_BASE_URL  default https://api.anthropic.com (overridable for tests)
package main

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

type config struct {
	apiKey, baseURL, staticDir, dataDir, accessCode string
	models                                          map[string]string
	maxTokens                                       map[string]int
	dailyLimit                                      int
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func loadConfig() config {
	limit := 3000
	fmt.Sscanf(env("DAILY_REQUEST_LIMIT", "3000"), "%d", &limit)
	return config{
		apiKey:     os.Getenv("ANTHROPIC_API_KEY"),
		baseURL:    strings.TrimRight(env("ANTHROPIC_BASE_URL", "https://api.anthropic.com"), "/"),
		staticDir:  env("STATIC_DIR", "./dist"),
		dataDir:    env("DATA_DIR", "./data"),
		accessCode: os.Getenv("ACCESS_CODE"),
		models: map[string]string{
			"quick":   env("MODEL_QUICK", "claude-haiku-5-5"),
			"default": env("MODEL_DEFAULT", "claude-sonnet-5-5"),
			"complex": env("MODEL_COMPLEX", "claude-sonnet-5-5"),
		},
		// Characters talk briefly; the case generator writes a long JSON file.
		maxTokens:  map[string]int{"quick": 1024, "default": 8000, "complex": 16000},
		dailyLimit: limit,
	}
}

type server struct {
	cfg    config
	client *http.Client
	mu     sync.Mutex
	day    string
	count  int
	perIP  map[string][]time.Time
}

func newServer(cfg config) *server {
	return &server{cfg: cfg, client: &http.Client{Timeout: 5 * time.Minute}, perIP: map[string][]time.Time{}}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", s.health)
	mux.HandleFunc("POST /api/claude", s.auth(s.claude))
	mux.HandleFunc("GET /api/store/{player}/{key}", s.auth(s.storeGet))
	mux.HandleFunc("PUT /api/store/{player}/{key}", s.auth(s.storePut))
	mux.Handle("/", staticHandler(s.cfg.staticDir))
	return mux
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]bool{"claude": s.cfg.apiKey != "", "store": true, "auth": s.cfg.accessCode != ""})
}

func (s *server) auth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.cfg.accessCode != "" && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Access-Code")), []byte(s.cfg.accessCode)) != 1 {
			writeJSON(w, 401, map[string]string{"error": "access code required"})
			return
		}
		next(w, r)
	}
}

// allow enforces a global daily cap and a per-IP burst limit (30 calls a minute).
func (s *server) allow(ip string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	today := time.Now().UTC().Format("2006-01-02")
	if s.day != today {
		// A new day: reset the daily count and forget yesterday's callers (L23).
		s.day, s.count, s.perIP = today, 0, map[string][]time.Time{}
	}
	if s.count >= s.cfg.dailyLimit {
		return errors.New("daily limit reached")
	}
	cut := time.Now().Add(-time.Minute)
	recent := s.perIP[ip][:0]
	for _, t := range s.perIP[ip] {
		if t.After(cut) {
			recent = append(recent, t)
		}
	}
	if len(recent) >= 30 {
		s.perIP[ip] = recent
		return errors.New("slow down")
	}
	s.perIP[ip] = append(recent, time.Now())
	s.count++
	return nil
}

// clientIP is the address our hosting proxy saw. Proxies append to X-Forwarded-For, so the
// last entry is the one Railway added; earlier entries come from the client and can be faked
// to dodge the per-IP limit (L22).
func clientIP(r *http.Request) string {
	if f := r.Header.Get("X-Forwarded-For"); f != "" {
		parts := strings.Split(f, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host := r.RemoteAddr
	if i := strings.LastIndex(host, ":"); i > 0 {
		host = host[:i]
	}
	return host
}

// claudeRequest is what the browser may ask for. Anything else is dropped.
type claudeRequest struct {
	Tier      string            `json:"tier"`
	System    string            `json:"system,omitempty"`
	Messages  []json.RawMessage `json:"messages"`
	Tools     []json.RawMessage `json:"tools,omitempty"`
	MaxTokens int               `json:"max_tokens,omitempty"`
	Effort    string            `json:"effort,omitempty"`   // low | medium | high
	Thinking  string            `json:"thinking,omitempty"` // "off": answer without thinking first
}

func (s *server) claude(w http.ResponseWriter, r *http.Request) {
	if s.cfg.apiKey == "" {
		writeJSON(w, 503, map[string]string{"error": "ANTHROPIC_API_KEY is not set on the server"})
		return
	}
	var req claudeRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 600<<10)).Decode(&req); err != nil {
		writeJSON(w, 400, map[string]string{"error": "bad request: " + err.Error()})
		return
	}
	model, ok := s.cfg.models[req.Tier]
	if !ok || len(req.Messages) == 0 || len(req.Tools) > 8 {
		writeJSON(w, 400, map[string]string{"error": "bad tier, messages or tools"})
		return
	}
	if err := s.allow(clientIP(r)); err != nil {
		writeJSON(w, 429, map[string]string{"error": err.Error()})
		return
	}
	maxTok := s.cfg.maxTokens[req.Tier]
	if req.MaxTokens > 0 && req.MaxTokens < maxTok {
		maxTok = req.MaxTokens
	}
	body := map[string]any{"model": model, "max_tokens": maxTok, "messages": req.Messages, "stream": true}
	if req.System != "" {
		body["system"] = req.System
	}
	if len(req.Tools) > 0 {
		body["tools"] = req.Tools
	}
	// Thinking counts toward max_tokens (L7, L28). Haiku 5.5 on the quick tier's short cap could
	// think away its whole budget, so quick calls never think. Sonnet 5.5 can't use "disabled";
	// "between_tools" makes it answer without thinking first, when a call asks for that.
	switch {
	case req.Tier == "quick":
		body["thinking"] = map[string]string{"type": "disabled"}
	case req.Thinking == "off":
		body["thinking"] = map[string]string{"type": "between_tools"}
	}
	if req.Effort == "low" || req.Effort == "medium" || req.Effort == "high" {
		body["output_config"] = map[string]string{"effort": req.Effort}
	}
	buf, _ := json.Marshal(body)
	start := time.Now()
	up, _ := http.NewRequestWithContext(r.Context(), "POST", s.cfg.baseURL+"/v1/messages", strings.NewReader(string(buf)))
	up.Header.Set("content-type", "application/json")
	up.Header.Set("x-api-key", s.cfg.apiKey)
	up.Header.Set("anthropic-version", "2023-06-01")
	resp, err := s.client.Do(up)
	if err != nil {
		writeJSON(w, 502, map[string]string{"error": "upstream unreachable"})
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		log.Printf("claude %s: upstream %d: %s", req.Tier, resp.StatusCode, b)
		writeJSON(w, resp.StatusCode, map[string]string{"error": "upstream error", "detail": string(b)})
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Model", model)
	fl, _ := w.(http.Flusher)
	chunk := make([]byte, 4096)
	var first time.Duration
	total := 0
	defer func() {
		log.Printf("claude %s: %s first byte %v, done %v, %d bytes", req.Tier, model, first.Round(time.Millisecond), time.Since(start).Round(time.Millisecond), total)
	}()
	for {
		n, err := resp.Body.Read(chunk)
		if n > 0 {
			if total == 0 {
				first = time.Since(start)
			}
			total += n
			w.Write(chunk[:n])
			if fl != nil {
				fl.Flush()
			}
		}
		if err != nil {
			return
		}
	}
}

// ---------- saves: one folder per player, one JSON file per key ----------

var (
	playerRe = regexp.MustCompile(`^[A-Za-z0-9-]{8,64}$`)
	keyRe    = regexp.MustCompile(`^[A-Za-z0-9._-]{1,80}$`)
)

func (s *server) savePath(r *http.Request) (string, bool) {
	p, k := r.PathValue("player"), r.PathValue("key")
	if !playerRe.MatchString(p) || !keyRe.MatchString(k) || strings.Contains(k, "..") {
		return "", false
	}
	return filepath.Join(s.cfg.dataDir, "players", p, k+".json"), true
}

func (s *server) storeGet(w http.ResponseWriter, r *http.Request) {
	path, ok := s.savePath(r)
	if !ok {
		writeJSON(w, 400, map[string]string{"error": "bad player or key"})
		return
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		writeJSON(w, 500, map[string]string{"error": "read failed"})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(b)
}

func (s *server) storePut(w http.ResponseWriter, r *http.Request) {
	path, ok := s.savePath(r)
	if !ok {
		writeJSON(w, 400, map[string]string{"error": "bad player or key"})
		return
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 2<<20))
	if err != nil || !json.Valid(b) {
		writeJSON(w, 400, map[string]string{"error": "body must be JSON under 2 MB"})
		return
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		writeJSON(w, 500, map[string]string{"error": "write failed"})
		return
	}
	// A temp file per request: two saves of the same key never write one file at once (L24).
	if err := writeAtomic(path, b); err != nil {
		writeJSON(w, 500, map[string]string{"error": "write failed"})
		return
	}
	w.WriteHeader(204)
}

func writeAtomic(path string, b []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".*.tmp")
	if err != nil {
		return err
	}
	_, werr := f.Write(b)
	cerr := f.Close()
	if werr != nil || cerr != nil {
		os.Remove(f.Name())
		return errors.Join(werr, cerr)
	}
	if err := os.Chmod(f.Name(), 0o644); err != nil {
		os.Remove(f.Name())
		return err
	}
	if err := os.Rename(f.Name(), path); err != nil {
		os.Remove(f.Name())
		return err
	}
	return nil
}

// ---------- static files ----------

func staticHandler(dir string) http.Handler {
	fs := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		if _, err := os.Stat(filepath.Join(dir, filepath.Clean(r.URL.Path))); err != nil {
			r.URL.Path = "/"
		}
		fs.ServeHTTP(w, r)
	})
}

func main() {
	cfg := loadConfig()
	port := env("PORT", "8080")
	if cfg.apiKey == "" {
		log.Print("ANTHROPIC_API_KEY not set: the game will run in offline mode")
	}
	if cfg.accessCode == "" {
		log.Print("ACCESS_CODE not set: anyone who can reach this server can spend your API credits")
	}
	log.Printf("mens-rea on :%s (static %s, data %s)", port, cfg.staticDir, cfg.dataDir)
	log.Fatal(http.ListenAndServe(":"+port, newServer(cfg).routes()))
}
