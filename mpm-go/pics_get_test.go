package main

import (
	"encoding/json"
	"strings"
	"testing"
)

// 前端 PhotoTable 调 getPicIds 时发出的就是这组字段（camelCase，和 Java GetPicsRequest 一致）。
const frontendGetPicIdsBody = `{"idOnly":true,"trashed":false,"star":null,"video":null,"order":"-taken_date","dateKey":"202212","path":null,"tag":null,"faceId":7}`

func TestGetPicsRequestBindsSnakeCasePayload(t *testing.T) {
	body := `{"id_only":true,"date_key":"202212","face_id":7,"id_rank":3}`
	var req GetPicsRequest
	if err := json.Unmarshal([]byte(body), &req); err != nil {
		t.Fatalf("bind snake_case payload: %v", err)
	}
	if !req.IdOnly || req.DateKey != "202212" || req.FaceId != 7 || req.IdRank != 3 {
		t.Fatalf("snake_case payload not bound: %+v", req)
	}
}

func TestGetPicsEmptyResultDataIsArray(t *testing.T) {
	c, w := createGinTest(`{"idOnly":true,"trashed":false,"order":"-id","dateKey":"190001"}`)
	getPics(c)

	body := w.Body.String()
	var resp struct {
		Data struct {
			Data json.RawMessage `json:"data"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(body), &resp); err != nil {
		t.Fatalf("response is not JSON: %v body=%s", err, body)
	}
	data := strings.TrimSpace(string(resp.Data.Data))
	if data != "[]" {
		t.Fatalf("empty id list must be [], got %s", data)
	}
}

func TestGetPicsIdOnlyItemsHaveID(t *testing.T) {
	c, w := createGinTest(`{"idOnly":true,"trashed":false,"order":"-id"}`)
	getPics(c)

	var resp struct {
		Data struct {
			Data []map[string]any `json:"data"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("response is not JSON: %v body=%s", err, w.Body.String())
	}
	if len(resp.Data.Data) == 0 {
		t.Fatal("expected photo ids")
	}
	if _, ok := resp.Data.Data[0]["id"]; !ok {
		t.Fatalf("id field missing: %#v", resp.Data.Data[0])
	}
}

func TestGetPicsDefaultsPageSize(t *testing.T) {
	c, w := createGinTest(`{"trashed":false,"order":"-id"}`)
	getPics(c)

	var resp struct {
		Data struct {
			Data []json.RawMessage `json:"data"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("response is not JSON: %v body=%s", err, w.Body.String())
	}
	if len(resp.Data.Data) != 75 {
		t.Fatalf("default page size = %d, want 75", len(resp.Data.Data))
	}
}

func TestGetPicsRequestBindsFrontendPayload(t *testing.T) {
	var req GetPicsRequest
	if err := json.Unmarshal([]byte(frontendGetPicIdsBody), &req); err != nil {
		t.Fatalf("bind frontend payload: %v", err)
	}
	if !req.IdOnly {
		t.Fatal("IdOnly = false, frontend field idOnly was ignored")
	}
	if req.DateKey != "202212" {
		t.Fatalf("DateKey = %q, want 202212", req.DateKey)
	}
	if req.FaceId != 7 {
		t.Fatalf("FaceId = %d, want 7", req.FaceId)
	}
	if req.Order != "-taken_date" {
		t.Fatalf("Order = %q", req.Order)
	}
}

func TestGetPicsIdOnlyDataIsArray(t *testing.T) {
	c, w := createGinTest(frontendGetPicIdsBody)
	getPics(c)

	body := w.Body.String()
	var resp struct {
		Code int `json:"code"`
		Data struct {
			Data json.RawMessage `json:"data"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(body), &resp); err != nil {
		t.Fatalf("response is not JSON: %v body=%s", err, body)
	}
	if resp.Code != 0 {
		t.Fatalf("code = %d body=%s", resp.Code, body)
	}
	data := strings.TrimSpace(string(resp.Data.Data))
	if data == "" || data == "null" || !strings.HasPrefix(data, "[") {
		t.Fatalf("data must be a JSON array, got %s", data)
	}
}
