package model

import "time"

type Session struct {
	ID        int64     `gorm:"column:id;primaryKey;autoIncrement"`
	UserID    int64     `gorm:"column:user_id;index"`
	TokenHash string    `gorm:"column:token_hash;uniqueIndex;size:64"`
	CreatedAt time.Time `gorm:"column:created_at"`
	ExpiresAt time.Time `gorm:"column:expires_at;index"`
}

func (*Session) TableName() string {
	return "t_sessions"
}
