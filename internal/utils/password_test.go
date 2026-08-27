package utils

import "testing"

func TestPasswordHashing(t *testing.T) {
	hash, err := HashPassword("Password1")
	if err != nil {
		t.Fatal(err)
	}
	if hash == "Password1" {
		t.Fatal("hash must not equal the plaintext password")
	}
	if !CheckPassword(hash, "Password1") {
		t.Fatal("correct password should verify")
	}
	if CheckPassword(hash, "wrong-password") {
		t.Fatal("wrong password must not verify")
	}
}
