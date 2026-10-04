-- Executado só na primeira inicialização do volume (docker-compose.dev.yml).
-- Cria o banco usado pelos testes automatizados, ao lado do banco de desenvolvimento "engrama".
CREATE DATABASE engrama_test OWNER engrama;
