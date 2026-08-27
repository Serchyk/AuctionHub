package utils

import (
	"testing"
	"time"
)

func TestJWT(t *testing.T) {
	secret := "test-secret"

	tok, err := GenerateToken(secret, 42, "user", time.Hour)
	if err != nil {
		t.Fatal(err)
	}

	claims, err := ParseToken(secret, tok)
	if err != nil {
		t.Fatal(err)
	}
	if claims.UserID != 42 {
		t.Fatalf("UserID = %d, want 42", claims.UserID)
	}
	if claims.Role != "user" {
		t.Fatalf("Role = %q, want user", claims.Role)
	}

	if _, err := ParseToken("wrong-secret", tok); err == nil {
		t.Fatal("parsing with the wrong secret must fail")
	}

	expired, _ := GenerateToken(secret, 1, "user", -time.Hour)
	if _, err := ParseToken(secret, expired); err == nil {
		t.Fatal("expired token must fail to parse")
	}
}
