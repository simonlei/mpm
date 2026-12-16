package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"mpm-go/model"
)

func TestRequiresAuthCoversMediaAndSkipsLogin(t *testing.T) {
	if requiresAuth(http.MethodPost, "/api/checkPassword") {
		t.Fatal("login stays public")
	}
	protected := []string{
		"/api/loadUsers",
		"/api/getPics",
		"/api/logout",
		"/cos/small/abc",
		"/get_face_img/1/2",
		"/geo_json_api/loadMarkersGeoJson",
	}
	for _, path := range protected {
		if !requiresAuth(http.MethodGet, path) || !requiresAuth(http.MethodPost, path) {
			t.Fatalf("%s must require auth", path)
		}
	}
	if requiresAuth(http.MethodGet, "/") || requiresAuth(http.MethodGet, "/photos") {
		t.Fatal("frontend assets stay public")
	}
}

func TestLegacyPasswordUpgradesAndArgon2Stays(t *testing.T) {
	const password = "secret"
	const salt = "salt-1"
	stored := legacyPasswordHash(password, salt)
	ok, upgrade := verifyPassword(password, salt, stored)
	if !ok || !upgrade {
		t.Fatalf("legacy verify ok=%v upgrade=%v", ok, upgrade)
	}
	ok, _ = verifyPassword("nope", salt, stored)
	if ok {
		t.Fatal("legacy hash accepted the wrong password")
	}

	next := hashPassword(password)
	ok, upgrade = verifyPassword(password, salt, next)
	if !ok || upgrade {
		t.Fatalf("argon2 verify ok=%v upgrade=%v", ok, upgrade)
	}
	ok, upgrade = verifyPassword("nope", salt, next)
	if ok || upgrade {
		t.Fatalf("argon2 wrong password ok=%v upgrade=%v", ok, upgrade)
	}
	ok, upgrade = verifyPassword(password, salt, "not-a-hash")
	if ok || upgrade {
		t.Fatalf("garbage hash ok=%v upgrade=%v", ok, upgrade)
	}
}

func TestLoginLockoutAndSharedFailureMessage(t *testing.T) {
	start := time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC)
	users := newMemUsers(accountUser{
		ID: 1, Account: "ada", Name: "Ada", Passwd: hashPassword("right"),
	})
	auth := newAuthService(users, newMemSessions())
	auth.now = func() time.Time { return start }
	const ip = "1.1.1.1"

	_, _, missingErr := auth.login("missing", "x", ip)
	_, _, wrongErr := auth.login("ada", "wrong", ip)
	if missingErr == nil || wrongErr == nil || missingErr.Error() != wrongErr.Error() || missingErr.Error() != errLoginFailed.Error() {
		t.Fatalf("messages missing=%v wrong=%v", missingErr, wrongErr)
	}
	for i := 0; i < maxLoginFailures-1; i++ {
		if _, _, err := auth.login("ada", "wrong", ip); err == nil || err.Error() != errLoginFailed.Error() {
			t.Fatalf("failure %d: %v", i, err)
		}
	}
	if _, _, err := auth.login("ada", "right", ip); err == nil {
		t.Fatal("locked login accepted the right password")
	}
	if _, _, err := auth.login("ada", "right", "8.8.8.8"); err != nil {
		t.Fatalf("other ip should still log in: %v", err)
	}

	auth.now = func() time.Time { return start.Add(loginWindow + time.Second) }
	user, token, err := auth.login("ada", "right", ip)
	if err != nil || token == "" || user.Account != "ada" {
		t.Fatalf("login after window: user=%+v token=%q err=%v", user, token, err)
	}
	if _, ok := auth.sessions.find(token); ok {
		t.Fatal("session store kept the raw token")
	}
	if _, ok := auth.sessions.find(hashToken(token)); !ok {
		t.Fatal("session store missing the token hash")
	}
	if got := users.upgraded[user.ID]; got != "" {
		t.Fatalf("argon2 password was rewritten: %s", got)
	}
}

func TestLegacyLoginRewritesPassword(t *testing.T) {
	users := newMemUsers(accountUser{
		ID: 7, Account: "ada", Salt: "s", Passwd: legacyPasswordHash("right", "s"),
	})
	auth := newAuthService(users, newMemSessions())
	if _, _, err := auth.login("ada", "right", "1.1.1.1"); err != nil {
		t.Fatal(err)
	}
	stored := users.byID(7).Passwd
	ok, upgrade := verifyPassword("right", "", stored)
	if !ok || upgrade {
		t.Fatalf("rewritten hash ok=%v upgrade=%v stored=%s", ok, upgrade, stored)
	}
}

func TestSessionExpiryLogoutAndPasswordRevoke(t *testing.T) {
	start := time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC)
	users := newMemUsers(accountUser{ID: 3, Account: "ada", Passwd: hashPassword("right")})
	sessions := newMemSessions()
	auth := newAuthService(users, sessions)
	auth.now = func() time.Time { return start }
	_, token, err := auth.login("ada", "right", "1.1.1.1")
	if err != nil {
		t.Fatal(err)
	}

	auth.now = func() time.Time { return start.Add(48 * time.Hour) }
	if _, ok := auth.identify(token); !ok {
		t.Fatal("active session was rejected")
	}
	rec, _ := sessions.find(hashToken(token))
	want := start.Add(48*time.Hour + sessionSlide)
	if !rec.ExpiresAt.Equal(want) {
		t.Fatalf("slide expiry = %s, want %s", rec.ExpiresAt, want)
	}

	auth.now = func() time.Time { return want.Add(time.Second) }
	if _, ok := auth.identify(token); ok {
		t.Fatal("idle session past the 7 day slide still identified")
	}

	auth.now = func() time.Time { return start }
	_, token, err = auth.login("ada", "right", "1.1.1.1")
	if err != nil {
		t.Fatal(err)
	}
	alive := start
	for alive.Add(sessionSlide).Before(start.Add(sessionAbsolute)) {
		alive = alive.Add(sessionSlide - time.Hour)
		at := alive
		auth.now = func() time.Time { return at }
		if _, ok := auth.identify(token); !ok {
			t.Fatalf("session rejected at %s", at)
		}
	}
	auth.now = func() time.Time { return start.Add(sessionAbsolute - time.Minute) }
	if _, ok := auth.identify(token); !ok {
		t.Fatal("session inside 30 days was rejected")
	}
	rec, _ = sessions.find(hashToken(token))
	want = start.Add(sessionAbsolute)
	if !rec.ExpiresAt.Equal(want) {
		t.Fatalf("absolute expiry = %s, want %s", rec.ExpiresAt, want)
	}

	auth.now = func() time.Time { return start.Add(sessionAbsolute + time.Second) }
	if _, ok := auth.identify(token); ok {
		t.Fatal("expired session still identified")
	}

	auth.now = func() time.Time { return start }
	_, token, _ = auth.login("ada", "right", "1.1.1.1")
	auth.logoutToken(token)
	if _, ok := auth.identify(token); ok {
		t.Fatal("logged out token still identified")
	}

	_, token, _ = auth.login("ada", "right", "1.1.1.1")
	auth.revokeUser(3)
	if _, ok := auth.identify(token); ok {
		t.Fatal("revoked token still identified")
	}
}

func TestUserWritePermissions(t *testing.T) {
	member := accountUser{ID: 2, Account: "ada", Name: "Ada", IsAdmin: false}
	admin := accountUser{ID: 1, Account: "root", IsAdmin: true}

	if authorizeUserWrite(member, 0) == nil || authorizeUserWrite(member, 9) == nil {
		t.Fatal("member created or edited another user")
	}
	if authorizeUserWrite(member, member.ID) != nil {
		t.Fatal("member cannot edit self")
	}
	if authorizeUserWrite(admin, 0) != nil || authorizeUserWrite(admin, 9) != nil {
		t.Fatal("admin was refused")
	}

	next := applyUserWrite(member, member, userChange{
		ID: member.ID, Account: "hacked", Name: "Ada Lovelace", FaceID: 4, IsAdmin: true, IsAdminSet: true,
	})
	if next.IsAdmin || next.Account != "ada" || next.Name != "Ada Lovelace" || next.FaceID != 4 {
		t.Fatalf("member write applied wrong fields: %+v", next)
	}
	promoted := applyUserWrite(admin, member, userChange{ID: member.ID, IsAdmin: true, IsAdminSet: true, Name: "Ada"})
	if !promoted.IsAdmin || promoted.Account != "ada" {
		t.Fatalf("admin write: %+v", promoted)
	}

	if authorizeDelete(member, 9) == nil || authorizeDelete(admin, admin.ID) == nil {
		t.Fatal("delete permission")
	}
	if authorizeDelete(admin, 9) != nil {
		t.Fatal("admin delete other")
	}
	if authorizeLoadUser(member, 9) == nil || authorizeLoadUser(member, member.ID) != nil || authorizeLoadUser(admin, 9) != nil {
		t.Fatal("load user permission")
	}
	if requireAdmin(member) == nil || requireAdmin(admin) != nil {
		t.Fatal("admin gate")
	}
}

func TestUserJSONOmitsSecrets(t *testing.T) {
	body, err := json.Marshal(model.TUser{Account: "ada", Salt: "s", Passwd: "p", Name: "Ada"})
	if err != nil {
		t.Fatal(err)
	}
	text := string(body)
	if strings.Contains(text, "salt") || strings.Contains(text, "passwd") || strings.Contains(text, `"s"`) || strings.Contains(text, `"p"`) {
		t.Fatalf("secrets leaked: %s", text)
	}
	if !strings.Contains(text, "ada") {
		t.Fatalf("account missing: %s", text)
	}
}

func TestRedactSecretsInLog(t *testing.T) {
	body := `{"account":"ada","passwd":"secret","token":"abc"}`
	out := logRequestBody("application/json", body)
	if strings.Contains(out, "secret") || strings.Contains(out, "abc") {
		t.Fatalf("secret left in log: %s", out)
	}
	if !strings.Contains(out, "ada") {
		t.Fatalf("account redacted: %s", out)
	}
	if logRequestBody("multipart/form-data; boundary=x", body) != "[multipart omitted]" {
		t.Fatal("multipart body was logged")
	}
}

func TestGateRejectsAnonymousMediaAndHonorsCookieAndBearer(t *testing.T) {
	gin.SetMode(gin.TestMode)
	users := newMemUsers(accountUser{ID: 1, Account: "ada", Name: "Ada", Passwd: hashPassword("right"), IsAdmin: true})
	auth := newAuthService(users, newMemSessions())
	r := gin.New()
	r.Use(auth.gate())
	r.POST("/api/checkPassword", auth.checkPassword)
	r.POST("/api/logout", auth.logout)
	r.GET("/cos/*path", func(c *gin.Context) { c.String(http.StatusOK, "pic") })
	r.GET("/geo_json_api/loadMarkersGeoJson", func(c *gin.Context) { c.Status(http.StatusOK) })
	r.GET("/get_face_img/:faceId/:infoId", func(c *gin.Context) { c.Status(http.StatusOK) })

	for _, path := range []string{"/cos/small/abc", "/geo_json_api/loadMarkersGeoJson", "/get_face_img/1/2"} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		r.ServeHTTP(w, req)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("%s status = %d, want 401", path, w.Code)
		}
	}

	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/checkPassword", strings.NewReader(`{"account":"ada","passwd":"wrong"}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), errLoginFailed.Error()) {
		t.Fatalf("bad login status=%d body=%s", w.Code, w.Body.String())
	}

	w = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/checkPassword", strings.NewReader(`{"account":"ada","passwd":"right"}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("login status = %d body=%s", w.Code, w.Body.String())
	}
	var resp struct {
		Data struct {
			Token   string `json:"token"`
			Account string `json:"account"`
			Passwd  string `json:"passwd"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if resp.Data.Token == "" || resp.Data.Account != "ada" || resp.Data.Passwd != "" {
		t.Fatalf("login payload: %+v", resp.Data)
	}
	cookies := w.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("cookies = %d", len(cookies))
	}
	cookie := cookies[0]
	if cookie.Name != sessionCookie || !cookie.HttpOnly || cookie.Secure || cookie.SameSite != http.SameSiteLaxMode || cookie.Path != "/" {
		t.Fatalf("cookie = %+v", cookie)
	}

	w = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/cos/small/abc", nil)
	req.AddCookie(cookie)
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("cookie request status = %d", w.Code)
	}

	w = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/cos/small/abc", nil)
	req.Header.Set("Authorization", "Bearer "+resp.Data.Token)
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("bearer request status = %d", w.Code)
	}

	w = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/logout", nil)
	req.Header.Set("Authorization", "Bearer "+resp.Data.Token)
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("logout status = %d", w.Code)
	}
	w = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/cos/small/abc", nil)
	req.Header.Set("Authorization", "Bearer "+resp.Data.Token)
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("token after logout status = %d", w.Code)
	}
}

type memUsers struct {
	mu       sync.Mutex
	users    map[int64]accountUser
	upgraded map[int64]string
}

func newMemUsers(users ...accountUser) *memUsers {
	m := &memUsers{users: map[int64]accountUser{}, upgraded: map[int64]string{}}
	for _, user := range users {
		m.users[user.ID] = user
	}
	return m
}

func (m *memUsers) findAccount(account string) (accountUser, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, user := range m.users {
		if user.Account == account {
			return user, true
		}
	}
	return accountUser{}, false
}

func (m *memUsers) findID(id int64) (accountUser, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	user, ok := m.users[id]
	return user, ok
}

func (m *memUsers) upgradePassword(id int64, hash string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	user := m.users[id]
	user.Passwd = hash
	user.Salt = ""
	m.users[id] = user
	m.upgraded[id] = hash
}

func (m *memUsers) byID(id int64) accountUser {
	user, _ := m.findID(id)
	return user
}

type memSessions struct {
	mu   sync.Mutex
	rows map[string]sessionRecord
}

func newMemSessions() *memSessions {
	return &memSessions{rows: map[string]sessionRecord{}}
}

func (m *memSessions) save(rec sessionRecord) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.rows[rec.TokenHash] = rec
}

func (m *memSessions) find(hash string) (sessionRecord, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.rows[hash]
	return rec, ok
}

func (m *memSessions) remove(hash string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.rows, hash)
}

func (m *memSessions) removeUser(id int64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for hash, rec := range m.rows {
		if rec.UserID == id {
			delete(m.rows, hash)
		}
	}
}

func (m *memSessions) touch(hash string, expires time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.rows[hash]
	if !ok {
		return
	}
	rec.ExpiresAt = expires
	m.rows[hash] = rec
}
