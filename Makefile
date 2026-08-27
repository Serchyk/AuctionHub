.PHONY: up down backend-test frontend-install frontend-build frontend-test

up:
	docker compose up --build

down:
	docker compose down

backend-test:
	go build ./... && go test ./...

frontend-install:
	cd web && npm install

frontend-build:
	cd web && npm run build

frontend-test:
	cd web && npm test
