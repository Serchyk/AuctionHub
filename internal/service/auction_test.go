package service

import (
	"testing"
	"time"
)

func TestDutchPrice(t *testing.T) {
	created := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	cases := []struct {
		name  string
		base  float64
		floor float64
		now   time.Time
		dur   int
		want  float64
	}{
		{"zero duration -> base", 1000, 500, created, 0, 1000},
		{"at start -> base", 1000, 500, created, 10, 1000},
		{"past end -> floor", 1000, 500, created.Add(20 * time.Minute), 10, 500},
		{"halfway linear", 1000, 500, created.Add(5 * time.Minute), 10, 750},
		{"quarter -> 875", 1000, 500, created.Add(2*time.Minute + 30*time.Second), 10, 875},
		{"never below floor", 100, 99, created.Add(10 * time.Minute), 10, 99},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := dutchPrice(c.base, c.floor, created, c.now, c.dur)
			if got != c.want {
				t.Fatalf("dutchPrice = %v, want %v", got, c.want)
			}
		})
	}
}
