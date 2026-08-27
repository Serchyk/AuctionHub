package repository

import "testing"

func TestNumericRoundtrip(t *testing.T) {
	for _, v := range []float64{0, 1234.56, -42.5, 999.999, 5000} {
		got := fromNumeric(toNumeric(v))
		if got != v {
			t.Fatalf("roundtrip(%v) = %v", v, got)
		}
	}
}
