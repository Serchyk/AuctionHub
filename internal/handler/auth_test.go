package handler

import "testing"

func TestValidPassword(t *testing.T) {
	valid := []string{"Password1", "abc12345", "A1bcdefg", "longenough9"}
	for _, p := range valid {
		if !validPassword(p) {
			t.Errorf("expected %q to be a valid password", p)
		}
	}

	invalid := []string{"short", "allletters", "12345678", "", "nodigithere", "1234567890"}
	for _, p := range invalid {
		if validPassword(p) {
			t.Errorf("expected %q to be an invalid password", p)
		}
	}
}

func TestEmailRegex(t *testing.T) {
	valid := []string{"a@b.co", "user.name@domain.org"}
	for _, e := range valid {
		if !emailRegex.MatchString(e) {
			t.Errorf("expected %q to be a valid email", e)
		}
	}

	invalid := []string{"a@b", "noatsign.com", "@x.com", "a b@c.com"}
	for _, e := range invalid {
		if emailRegex.MatchString(e) {
			t.Errorf("expected %q to be an invalid email", e)
		}
	}
}

func TestTgHandleRegex(t *testing.T) {
	valid := []string{"alex1", "A_b_c", "user_99"}
	for _, h := range valid {
		if !tgHandleRegex.MatchString(h) {
			t.Errorf("expected %q to be a valid Telegram handle", h)
		}
	}

	invalid := []string{"ab", "1abc", "bad char", ""}
	for _, h := range invalid {
		if tgHandleRegex.MatchString(h) {
			t.Errorf("expected %q to be an invalid Telegram handle", h)
		}
	}
}
