package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func testServer(t *testing.T, upstream http.HandlerFunc, access string) *httptest.Server {
	t.Helper()
	up := httptest.NewServer(upstream)
	t.Cleanup(up.Close)
	static := t.TempDir()
	os.WriteFile(filepath.Join(static, "index.html"), []byte("<!DOCTYPE html><title>Mens Rea</title>"), 0o644)
	cfg := loadConfig()
	cfg.apiKey, cfg.baseURL, cfg.staticDir, cfg.dataDir, cfg.accessCode = "sk-test", up.URL, static, t.TempDir(), access
	srv := httptest.NewServer(newServer(cfg).routes())
	t.Cleanup(srv.Close)
	return srv
}

func TestClaudeProxyPicksModelAndHidesKey(t *testing.T) {
	var got map[string]any
	var gotKey string
	srv := testServer(t, func(w http.ResponseWriter, r *http.Request) {
		gotKey = r.Header.Get("x-api-key")
		json.NewDecoder(r.Body).Decode(&got)
		w.Header().Set("Content-Type", "text/event-stream")
		io.WriteString(w, "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n")
	}, "")
	body := `{"tier":"quick","messages":[{"role":"user","content":"hi"}],"max_tokens":999999,"model":"claude-opus-hack"}`
	resp, err := http.Post(srv.URL+"/api/claude", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 || !strings.Contains(string(b), "message_stop") {
		t.Fatalf("status %d body %s", resp.StatusCode, b)
	}
	if gotKey != "sk-test" || got["model"] != "claude-haiku-5-5" || got["max_tokens"].(float64) != 1024 || got["stream"] != true {
		t.Fatalf("upstream got key=%q body=%v", gotKey, got)
	}
	if th, _ := got["thinking"].(map[string]any); th["type"] != "disabled" {
		t.Fatalf("quick tier should turn thinking off, got %v", got["thinking"])
	}
}

func TestAccessCodeAndStore(t *testing.T) {
	srv := testServer(t, func(w http.ResponseWriter, r *http.Request) {}, "letmein")
	url := srv.URL + "/api/store/player-12345678/career"
	req, _ := http.NewRequest("PUT", url, strings.NewReader(`{"name":"David"}`))
	if resp, _ := http.DefaultClient.Do(req); resp.StatusCode != 401 {
		t.Fatalf("want 401 without code, got %d", resp.StatusCode)
	}
	req, _ = http.NewRequest("PUT", url, strings.NewReader(`{"name":"David"}`))
	req.Header.Set("X-Access-Code", "letmein")
	if resp, _ := http.DefaultClient.Do(req); resp.StatusCode != 204 {
		t.Fatalf("want 204, got %d", resp.StatusCode)
	}
	req, _ = http.NewRequest("GET", url, nil)
	req.Header.Set("X-Access-Code", "letmein")
	resp, _ := http.DefaultClient.Do(req)
	b, _ := io.ReadAll(resp.Body)
	if string(b) != `{"name":"David"}` {
		t.Fatalf("got %s", b)
	}
	for _, bad := range []string{"/api/store/short/career", "/api/store/player-12345678/a..b", "/api/store/player-12345678/%2e%2e"} {
		req, _ = http.NewRequest("GET", srv.URL+bad, nil)
		req.Header.Set("X-Access-Code", "letmein")
		if resp, _ := http.DefaultClient.Do(req); resp.StatusCode != 400 && resp.StatusCode != 404 {
			t.Fatalf("%s: got %d", bad, resp.StatusCode)
		}
	}
}

func TestStaticFallsBackToIndex(t *testing.T) {
	srv := testServer(t, func(w http.ResponseWriter, r *http.Request) {}, "")
	resp, _ := http.Get(srv.URL + "/some/deep/link")
	b, _ := io.ReadAll(resp.Body)
	if !strings.Contains(string(b), "Mens Rea") {
		t.Fatalf("got %s", b)
	}
	resp, _ = http.Get(srv.URL + "/api/health")
	b, _ = io.ReadAll(resp.Body)
	if !strings.Contains(string(b), `"claude":true`) {
		t.Fatalf("health %s", b)
	}
}

// L7 (docs/lessons.md): Haiku's thinking ate the quick tier's token cap, so quick turns it off.
// Sonnet 5.5 rejects thinking "disabled" with a 400, so the default tier must not send it.
func TestThinkingSettingsPerTier(t *testing.T) {
	for tier, wantOff := range map[string]bool{"quick": true, "default": false, "complex": false} {
		var got map[string]any
		srv := testServer(t, func(w http.ResponseWriter, r *http.Request) {
			json.NewDecoder(r.Body).Decode(&got)
			w.Header().Set("Content-Type", "text/event-stream")
			io.WriteString(w, "data: {\"type\":\"message_stop\"}\n\n")
		}, "")
		body := `{"tier":"` + tier + `","messages":[{"role":"user","content":"hi"}]}`
		resp, err := http.Post(srv.URL+"/api/claude", "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		th, has := got["thinking"].(map[string]any)
		if wantOff && (!has || th["type"] != "disabled") {
			t.Errorf("%s: want thinking disabled, got %v", tier, got["thinking"])
		}
		if !wantOff && has {
			t.Errorf("%s: must not override thinking (Sonnet 5.5 rejects disabled), got %v", tier, th)
		}
		if mt := got["max_tokens"].(float64); !wantOff && mt < 8000 {
			t.Errorf("%s: max_tokens %v leaves too little room for thinking", tier, mt)
		}
	}
}
