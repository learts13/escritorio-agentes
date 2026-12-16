# Execute com -j4. Cada grupo Python tem seu próprio processo e diretório de dados.
# As montagens de cenas e mundo ficam fora deste grupo por causa do pico de memória.
SHELL := /bin/bash
.SHELLFLAGS := -eo pipefail -c
.PHONY: validar js contas escritorio ponte demais

validar: js contas escritorio ponte demais

js:
	for t in test_*.js; do node "$$t"; done

# Partição de test_[!m]*.py. O módulo test_escritorio concentra mais de 260 casos.
contas:
	python3 -B -I -m unittest discover -p "test_[a-d]*.py"

escritorio:
	python3 -B -I -m unittest discover -p "test_e*.py"

ponte:
	cd ponte && go test -p 2 ./...

demais:
	python3 -B -I -m unittest discover -p "test_[!a-em]*.py"
	python3 -B -I -m unittest discover -p "test_m[!o]*.py"
	python3 -B -I ferramentas/checar_seguranca.py .
