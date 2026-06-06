IMAGE ?= cloud-native-csv-processor:local
KIND_CLUSTER ?= cluster-east
NAMESPACE ?= csv-processor

.PHONY: test run-local docker-build compose-up compose-down kind-load k8s-apply k8s-delete

test:
	npm test

run-local:
	set APP_DATA_DIR=app-data&& npm start

docker-build:
	docker build -t $(IMAGE) .

compose-up:
	docker compose up --build

compose-down:
	docker compose down

kind-load:
	kind load docker-image $(IMAGE) --name $(KIND_CLUSTER)

k8s-apply:
	kubectl apply -f k8s/

k8s-delete:
	kubectl delete -f k8s/ --ignore-not-found=true
