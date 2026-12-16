package main

import (
	"time"

	"mpm-go/model"
)

type dbUsers struct{}

func (dbUsers) findAccount(account string) (accountUser, bool) {
	var user model.TUser
	db().Where("account = ?", account).First(&user)
	if user.ID == 0 {
		return accountUser{}, false
	}
	return accountFromModel(user), true
}

func (dbUsers) findID(id int64) (accountUser, bool) {
	var user model.TUser
	db().Where("id = ?", id).First(&user)
	if user.ID == 0 {
		return accountUser{}, false
	}
	return accountFromModel(user), true
}

func (dbUsers) upgradePassword(id int64, hash string) {
	db().Model(&model.TUser{}).Where("id = ?", id).UpdateColumns(map[string]any{
		"passwd": hash,
		"salt":   "",
	})
}

func accountFromModel(user model.TUser) accountUser {
	admin := false
	if user.IsAdmin != nil {
		admin = *user.IsAdmin
	}
	return accountUser{
		ID:      user.ID,
		Account: user.Account,
		Name:    user.Name,
		FaceID:  user.FaceId,
		IsAdmin: admin,
		Passwd:  user.Passwd,
		Salt:    user.Salt,
	}
}

type dbSessions struct{}

func (dbSessions) save(rec sessionRecord) {
	db().Create(&model.Session{
		UserID:    rec.UserID,
		TokenHash: rec.TokenHash,
		CreatedAt: rec.CreatedAt,
		ExpiresAt: rec.ExpiresAt,
	})
}

func (dbSessions) find(hash string) (sessionRecord, bool) {
	var row model.Session
	db().Where("token_hash = ?", hash).First(&row)
	if row.ID == 0 {
		return sessionRecord{}, false
	}
	return sessionRecord{
		UserID:    row.UserID,
		TokenHash: row.TokenHash,
		CreatedAt: row.CreatedAt,
		ExpiresAt: row.ExpiresAt,
	}, true
}

func (dbSessions) remove(hash string) {
	db().Where("token_hash = ?", hash).Delete(&model.Session{})
}

func (dbSessions) removeUser(id int64) {
	db().Where("user_id = ?", id).Delete(&model.Session{})
}

func (dbSessions) touch(hash string, expires time.Time) {
	db().Model(&model.Session{}).Where("token_hash = ?", hash).Update("expires_at", expires)
}
