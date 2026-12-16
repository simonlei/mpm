package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/argon2"
)

const (
	sessionCookie    = "mpm_session"
	ctxUserKey       = "authUser"
	sessionSlide     = 7 * 24 * time.Hour
	sessionAbsolute  = 30 * 24 * time.Hour
	loginWindow      = 15 * time.Minute
	maxLoginFailures = 5
	argonTime        = uint32(2)
	argonMemory      = uint32(19 * 1024)
	argonThreads     = uint8(1)
	argonKeyLen      = uint32(32)
)

var (
	errLoginFailed = errors.New("账号或密码错误")
	errForbidden   = errors.New("无权限访问")
)

type accountUser struct {
	ID      int64
	Account string
	Name    string
	FaceID  int64
	IsAdmin bool
	Passwd  string
	Salt    string
}

type userChange struct {
	ID         int64
	Account    string
	Name       string
	FaceID     int64
	IsAdmin    bool
	IsAdminSet bool
	Passwd     string
}

type sessionRecord struct {
	UserID    int64
	TokenHash string
	CreatedAt time.Time
	ExpiresAt time.Time
}

type userDirectory interface {
	findAccount(account string) (accountUser, bool)
	findID(id int64) (accountUser, bool)
	upgradePassword(id int64, hash string)
}

type sessionStore interface {
	save(sessionRecord)
	find(tokenHash string) (sessionRecord, bool)
	remove(tokenHash string)
	removeUser(userID int64)
	touch(tokenHash string, expiresAt time.Time)
}

type authService struct {
	users    userDirectory
	sessions sessionStore
	limiter  *loginLimiter
	now      func() time.Time
}

type loginResult struct {
	ID      int64  `json:"id"`
	Account string `json:"account"`
	Name    string `json:"name"`
	FaceId  int64  `json:"face_id"`
	IsAdmin bool   `json:"is_admin"`
	Token   string `json:"token"`
}

var (
	sharedLoginLimiter = newLoginLimiter()
	dummyPasswordHash  = hashPassword("mpm-dummy-password")
	secretJSONField    = regexp.MustCompile(`"(?i:passwd|password|token|signature)"\s*:\s*"(?:\\.|[^"\\])*"`)
)

func newAuthService(users userDirectory, sessions sessionStore) *authService {
	return &authService{
		users:    users,
		sessions: sessions,
		limiter:  newLoginLimiter(),
		now:      time.Now,
	}
}

func requestAuth() *authService {
	return &authService{
		users:    dbUsers{},
		sessions: dbSessions{},
		limiter:  sharedLoginLimiter,
		now:      time.Now,
	}
}

func checkPassword(c *gin.Context) {
	requestAuth().checkPassword(c)
}

func logout(c *gin.Context) {
	requestAuth().logout(c)
}

func currentUser(c *gin.Context) accountUser {
	v, ok := c.Get(ctxUserKey)
	if !ok {
		panic("未登录")
	}
	user, ok := v.(accountUser)
	if !ok {
		panic("未登录")
	}
	return user
}

func requiresAuth(method, path string) bool {
	path = normalizePath(path)
	if method == http.MethodPost && path == "/api/checkPassword" {
		return false
	}
	switch {
	case path == "/api" || strings.HasPrefix(path, "/api/"):
		return true
	case path == "/cos" || strings.HasPrefix(path, "/cos/"):
		return true
	case strings.HasPrefix(path, "/get_face_img/"):
		return true
	case path == "/geo_json_api" || strings.HasPrefix(path, "/geo_json_api/"):
		return true
	default:
		return false
	}
}

func normalizePath(path string) string {
	if len(path) > 1 && strings.HasSuffix(path, "/") {
		return strings.TrimSuffix(path, "/")
	}
	return path
}

func (a *authService) gate() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !a.allow(c) {
			c.AbortWithStatus(http.StatusUnauthorized)
			return
		}
		c.Next()
	}
}

func (a *authService) allow(c *gin.Context) bool {
	if !requiresAuth(c.Request.Method, c.Request.URL.Path) {
		return true
	}
	user, ok := a.identify(tokenFromRequest(c))
	if !ok {
		return false
	}
	c.Set(ctxUserKey, user)
	return true
}

func (a *authService) checkPassword(c *gin.Context) {
	var req struct {
		Account string `json:"account"`
		Passwd  string `json:"passwd"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		writeAuthError(c, errLoginFailed.Error())
		return
	}
	user, token, err := a.login(req.Account, req.Passwd, c.ClientIP())
	if err != nil {
		writeAuthError(c, err.Error())
		return
	}
	setSessionCookie(c, token)
	c.JSON(http.StatusOK, Response{Data: loginResult{
		ID:      user.ID,
		Account: user.Account,
		Name:    user.Name,
		FaceId:  user.FaceID,
		IsAdmin: user.IsAdmin,
		Token:   token,
	}})
}

func writeAuthError(c *gin.Context, message string) {
	c.JSON(http.StatusOK, gin.H{
		"code":    -20001,
		"message": message,
		"error": gin.H{
			"code":    -20001,
			"message": message,
		},
	})
}

func (a *authService) logout(c *gin.Context) {
	a.logoutToken(tokenFromRequest(c))
	clearSessionCookie(c)
	c.JSON(http.StatusOK, Response{Data: true})
}

func (a *authService) login(account, password, ip string) (accountUser, string, error) {
	key := ip + "\x00" + account
	now := a.now()
	if !a.limiter.allow(key, now) {
		return accountUser{}, "", errLoginFailed
	}
	user, ok := a.users.findAccount(account)
	if !ok {
		verifyPassword(password, "", dummyPasswordHash)
		a.limiter.fail(key, now)
		return accountUser{}, "", errLoginFailed
	}
	match, upgrade := verifyPassword(password, user.Salt, user.Passwd)
	if !match {
		a.limiter.fail(key, now)
		return accountUser{}, "", errLoginFailed
	}
	a.limiter.reset(key)
	if upgrade {
		next := hashPassword(password)
		a.users.upgradePassword(user.ID, next)
		user.Passwd = next
		user.Salt = ""
	}
	token, err := newSessionToken()
	if err != nil {
		return accountUser{}, "", err
	}
	a.sessions.save(sessionRecord{
		UserID:    user.ID,
		TokenHash: hashToken(token),
		CreatedAt: now,
		ExpiresAt: now.Add(sessionSlide),
	})
	user.Passwd = ""
	user.Salt = ""
	return user, token, nil
}

func (a *authService) identify(token string) (accountUser, bool) {
	if token == "" {
		return accountUser{}, false
	}
	rec, ok := a.sessions.find(hashToken(token))
	if !ok {
		return accountUser{}, false
	}
	now := a.now()
	if !now.Before(rec.ExpiresAt) {
		a.sessions.remove(rec.TokenHash)
		return accountUser{}, false
	}
	user, ok := a.users.findID(rec.UserID)
	if !ok {
		a.sessions.remove(rec.TokenHash)
		return accountUser{}, false
	}
	if next, slide := slideExpiry(rec.CreatedAt, rec.ExpiresAt, now); slide {
		a.sessions.touch(rec.TokenHash, next)
	}
	user.Passwd = ""
	user.Salt = ""
	return user, true
}

func (a *authService) logoutToken(token string) {
	if token == "" {
		return
	}
	a.sessions.remove(hashToken(token))
}

func (a *authService) revokeUser(id int64) {
	a.sessions.removeUser(id)
}

func slideExpiry(created, expires, now time.Time) (time.Time, bool) {
	next := now.Add(sessionSlide)
	cap := created.Add(sessionAbsolute)
	if next.After(cap) {
		next = cap
	}
	if !next.After(expires.Add(time.Hour)) {
		return expires, false
	}
	return next, true
}

func tokenFromRequest(c *gin.Context) string {
	header := c.GetHeader("Authorization")
	const prefix = "Bearer "
	if strings.HasPrefix(header, prefix) {
		if token := strings.TrimSpace(header[len(prefix):]); token != "" {
			return token
		}
	}
	token, err := c.Cookie(sessionCookie)
	if err != nil {
		return ""
	}
	return token
}

func setSessionCookie(c *gin.Context, token string) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(sessionCookie, token, int(sessionAbsolute.Seconds()), "/", "", false, true)
}

func clearSessionCookie(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(sessionCookie, "", -1, "/", "", false, true)
}

func newSessionToken() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func legacyPasswordHash(password, salt string) string {
	sum := sha256.Sum256([]byte(password + salt))
	return fmt.Sprintf("%X", sum)
}

func hashPassword(password string) string {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		panic(err)
	}
	sum := argon2.IDKey([]byte(password), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	return fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
		argonMemory, argonTime, argonThreads,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(sum),
	)
}

func verifyPassword(password, salt, stored string) (bool, bool) {
	if strings.HasPrefix(stored, "$argon2id$") {
		return verifyArgon2(password, stored), false
	}
	if stored == "" {
		return false, false
	}
	got := legacyPasswordHash(password, salt)
	if subtle.ConstantTimeCompare([]byte(got), []byte(stored)) == 1 {
		return true, true
	}
	return false, false
}

func verifyArgon2(password, stored string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return false
	}
	var memory, timeCost uint32
	var threads uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &memory, &timeCost, &threads); err != nil {
		return false
	}
	if memory == 0 || timeCost == 0 || threads == 0 {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		return false
	}
	want, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil || len(want) == 0 {
		return false
	}
	got := argon2.IDKey([]byte(password), salt, timeCost, memory, threads, uint32(len(want)))
	return subtle.ConstantTimeCompare(got, want) == 1
}

func requireAdmin(actor accountUser) error {
	if !actor.IsAdmin {
		return errForbidden
	}
	return nil
}

func authorizeUserWrite(actor accountUser, targetID int64) error {
	if targetID != actor.ID && !actor.IsAdmin {
		return errForbidden
	}
	return nil
}

func authorizeDelete(actor accountUser, targetID int64) error {
	if !actor.IsAdmin {
		return errForbidden
	}
	if actor.ID == targetID {
		return errors.New("不能删除当前登录用户")
	}
	return nil
}

func authorizeLoadUser(actor accountUser, targetID int64) error {
	if actor.IsAdmin || actor.ID == targetID {
		return nil
	}
	return errForbidden
}

func applyUserWrite(actor, current accountUser, req userChange) accountUser {
	next := current
	next.Name = req.Name
	next.FaceID = req.FaceID
	if actor.IsAdmin && req.IsAdminSet {
		next.IsAdmin = req.IsAdmin
	}
	return next
}

func redactSecrets(body string) string {
	return secretJSONField.ReplaceAllStringFunc(body, func(match string) string {
		colon := strings.Index(match, ":")
		return match[:colon] + `: "***"`
	})
}

func logRequestBody(contentType, body string) string {
	if strings.Contains(strings.ToLower(contentType), "multipart/") {
		return "[multipart omitted]"
	}
	redacted := redactSecrets(body)
	if len(redacted) > 500 {
		return redacted[:500] + "...(truncated)"
	}
	return redacted
}

type loginLimiter struct {
	mu    sync.Mutex
	fails map[string][]time.Time
}

func newLoginLimiter() *loginLimiter {
	return &loginLimiter{fails: map[string][]time.Time{}}
}

func (l *loginLimiter) prune(key string, now time.Time) {
	kept := l.fails[key][:0]
	for _, at := range l.fails[key] {
		if now.Sub(at) < loginWindow {
			kept = append(kept, at)
		}
	}
	if len(kept) == 0 {
		delete(l.fails, key)
		return
	}
	l.fails[key] = kept
}

func (l *loginLimiter) allow(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.prune(key, now)
	return len(l.fails[key]) < maxLoginFailures
}

func (l *loginLimiter) fail(key string, now time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.prune(key, now)
	l.fails[key] = append(l.fails[key], now)
}

func (l *loginLimiter) reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.fails, key)
}
