package main

import (
	"strings"

	"mpm-go/model"

	"github.com/gin-gonic/gin"
)

func createOrUpdateUser(c *gin.Context) {
	actor := currentUser(c)
	var req model.TUser
	if err := c.ShouldBindJSON(&req); err != nil {
		panic("参数错误")
	}
	if err := authorizeUserWrite(actor, req.ID); err != nil {
		panic(err.Error())
	}
	if req.ID == 0 {
		if strings.TrimSpace(req.Account) == "" || req.Passwd == "" {
			panic("请填写账号和密码")
		}
		req.Salt = ""
		req.Passwd = hashPassword(req.Passwd)
		if req.IsAdmin == nil {
			admin := false
			req.IsAdmin = &admin
		}
		db().Create(&req)
		c.JSON(200, Response{0, true})
		return
	}

	var user model.TUser
	db().First(&user, "id = ?", req.ID)
	if user.ID == 0 {
		panic("用户不存在")
	}
	next := applyUserWrite(actor, accountFromModel(user), userChange{
		ID:         req.ID,
		Account:    req.Account,
		Name:       req.Name,
		FaceID:     req.FaceId,
		IsAdmin:    req.IsAdmin != nil && *req.IsAdmin,
		IsAdminSet: req.IsAdmin != nil,
		Passwd:     req.Passwd,
	})
	user.Name = next.Name
	user.FaceId = next.FaceID
	admin := next.IsAdmin
	user.IsAdmin = &admin
	if req.Passwd != "" {
		user.Passwd = hashPassword(req.Passwd)
		user.Salt = ""
		db().Save(&user)
		requestAuth().revokeUser(user.ID)
		if actor.ID == user.ID {
			clearSessionCookie(c)
		}
	} else {
		db().Save(&user)
	}
	c.JSON(200, Response{0, true})
}

func loadUsers(c *gin.Context) {
	if !currentUser(c).IsAdmin {
		panic(errForbidden.Error())
	}
	var users []model.TUser
	db().Find(&users)
	c.JSON(200, Response{0, users})
}

func loadUser(c *gin.Context) {
	actor := currentUser(c)
	var req IdReq
	c.BindJSON(&req)
	if err := authorizeLoadUser(actor, int64(req.Id)); err != nil {
		panic(err.Error())
	}
	var user model.TUser
	db().First(&user, "id = ?", req.Id)
	c.JSON(200, Response{0, user})
}

func deleteUser(c *gin.Context) {
	actor := currentUser(c)
	var req IdReq
	c.BindJSON(&req)
	if err := authorizeDelete(actor, int64(req.Id)); err != nil {
		panic(err.Error())
	}
	db().Delete(&model.TUser{}, req.Id)
	requestAuth().revokeUser(int64(req.Id))
	c.JSON(200, Response{0, true})
}
