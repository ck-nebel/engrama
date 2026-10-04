# Guia de implantação

Como colocar a plataforma no ar para o estudo com participantes: publicação do código no GitHub, hospedagem (gratuita ou em servidor próprio), cópias de segurança, atualização e solução de problemas.

> Os limites e preços dos serviços citados foram conferidos em setembro de 2026 e mudam com frequência: confira nas páginas oficiais antes de decidir.

## Sumário

1. [Onde hospedar](#1-onde-hospedar)
2. [Publicar o código no GitHub](#2-publicar-o-código-no-github)
3. [Hospedagem gratuita: Render + Neon](#3-hospedagem-gratuita-render--neon)
4. [Servidor próprio (VPS) com Docker e HTTPS](#4-servidor-próprio-vps-com-docker-e-https)
5. [Rede local (sem domínio)](#5-rede-local-sem-domínio)
6. [Custos e limites da IA](#6-custos-e-limites-da-ia)
7. [Solução de problemas](#7-solução-de-problemas)

## 1. Onde hospedar

| Opção                                         | Custo                                                              | Quando usar                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| **GitHub + Render + Neon** (recomendada)      | Grátis; US$ 7/mês no Render se não quiser que o site hiberne        | Piloto e estudo: publica direto do GitHub, com HTTPS, sem administrar servidor. [Seção 3](#3-hospedagem-gratuita-render--neon). |
| Servidor próprio (VPS) com Docker             | Mensalidade do servidor                                            | Controle total e sem hibernação; exige alguma administração. [Seção 4](#4-servidor-próprio-vps-com-docker-e-https). |
| Computador local ou do laboratório            | Grátis                                                             | Demonstrações e sessões presenciais na mesma rede. [Seção 5](#5-rede-local-sem-domínio).                     |

### Por que não o Vercel

O Vercel é ótimo para sites e front-ends, mas não para o servidor desta plataforma sem reescrever partes dele:

- **O servidor não fica ligado.** O Vercel executa o back-end — inclusive contêineres — como funções ligadas a cada requisição, e não como um servidor sempre ativo ([Vercel](https://vercel.com/kb/guide/docker-on-vercel-vs-render)). A geração de perguntas depende de um servidor ativo: a API responde na hora e continua gerando em segundo plano enquanto a tela acompanha o progresso; numa função, esse trabalho pode ser interrompido.
- **Limite de 4,5 MB por requisição** ([Vercel](https://vercel.com/docs/functions/limitations)): PDFs maiores seriam recusados (a plataforma aceita até 10 MB).
- **Até 5 minutos por requisição no plano gratuito**: materiais longos podem levar mais que isso para gerar todas as perguntas.
- **Não inclui banco de dados**: o PostgreSQL teria de vir de outro serviço (como o Neon) de qualquer forma.

Adaptar tudo isso exigiria filas de tarefas e outra forma de envio de arquivos — mudanças arriscadas às vésperas da coleta de dados. O Render executa o mesmo `Dockerfile` do projeto como um servidor comum, sem alterações.

## 2. Publicar o código no GitHub

1. Crie uma conta em [github.com](https://github.com) (se ainda não tiver) e clique em **New repository**.
2. Dê o nome `engrama`, escolha **Private** (recomendado até a defesa; o Render acessa repositórios privados) e **não** marque as opções de criar README, `.gitignore` ou licença — o projeto já tem esses arquivos. Clique em **Create repository**.
3. Descompacte o projeto no seu computador e, na pasta `engrama`, rode (é preciso ter o [Git](https://git-scm.com/downloads) instalado):

   ```bash
   git init -b main
   git add .
   git status        # confira: não podem aparecer .env, node_modules nem dist
   git commit -m "Primeira versão da plataforma Engrama"
   git remote add origin https://github.com/SEU-USUARIO/engrama.git
   git push -u origin main
   ```

   No primeiro `git push`, o Git pede para entrar na sua conta do GitHub (no Windows, abre o navegador).

   **Sem linha de comando:** instale o [GitHub Desktop](https://desktop.github.com/), use **File → Add local repository**, escolha a pasta `engrama`, aceite criar o repositório, faça o primeiro commit e clique em **Publish repository** (deixe marcado “Keep this code private”).

4. Na aba **Actions** do repositório, acompanhe os testes automáticos (`.github/workflows/ci.yml`): eles rodam a cada envio e levam alguns minutos. Repositórios privados têm uma cota mensal gratuita de minutos, suficiente para este projeto.

> Senhas e chaves nunca vão para o GitHub: o `.gitignore` exclui o `.env`. Na hospedagem, elas são cadastradas como variáveis de ambiente.

## 3. Hospedagem gratuita: Render + Neon

- **[Render](https://render.com)** executa a aplicação (a API e o site) a partir do `Dockerfile`, com HTTPS automático. O arquivo `render.yaml` (Blueprint) já traz toda a configuração.
- **[Neon](https://neon.com)** hospeda o PostgreSQL. O banco gratuito do próprio Render **expira 30 dias após a criação** ([Render](https://render.com/docs/free)) — pouco para piloto + três semanas de estudo + pós-teste —, e o do Neon não expira.

### 3.1 Criar o banco no Neon

1. Crie a conta em [neon.com](https://neon.com) (dá para entrar com a conta do GitHub).
2. Crie um projeto chamado `engrama`, na região **AWS US East 1 (N. Virginia)**. A região não pode ser mudada depois, e ela precisa ficar perto do servidor do Render (região _virginia_): cada página faz várias consultas ao banco, e a distância somaria atraso a cada uma.
3. Em **Connect**, copie a _connection string_ (começa com `postgresql://` e termina com `?sslmode=require…`). Guarde-a com cuidado: ela contém a senha do banco.

### 3.2 Criar o serviço no Render

1. Crie a conta em [render.com](https://render.com) entrando com o GitHub.
2. No painel, clique em **New → Blueprint** e escolha o repositório `engrama` (autorize o Render a acessá-lo, se pedir).
3. O Render lê o `render.yaml` e pede os valores que não ficam no repositório:

   | Variável            | O que colocar                                                                                         |
   | ------------------- | ----------------------------------------------------------------------------------------------------- |
   | `DATABASE_URL`      | A connection string copiada do Neon.                                                                  |
   | `LLM_PROVIDER`      | `openai`, `anthropic`, `gemini` ou `openai-compatible` (em branco = modo demonstração, sem IA).       |
   | `LLM_API_KEY`       | A chave de API do provedor escolhido.                                                                 |
   | `LLM_MODEL`         | O modelo a usar durante todo o estudo (em branco = modelo padrão do provedor).                        |
   | `RESEARCHER_EMAILS` | O seu e-mail: ao se cadastrar com ele, você recebe o papel de pesquisador.                            |
   | `INVITE_CODE`       | O código de convite que os participantes vão digitar no cadastro.                                     |

   O `JWT_SECRET` é gerado automaticamente; `COOKIE_SECURE` e `REGISTRATION_OPEN` já vêm definidos.

4. Confirme. A primeira construção leva alguns minutos. Ao final, o endereço aparece no painel — algo como `https://engrama.onrender.com` (o Render acrescenta um sufixo se o nome estiver em uso).
5. Abra o endereço, **cadastre-se primeiro com o e-mail de pesquisador** e confira o **Painel da pesquisa**. As tabelas do banco são criadas automaticamente na primeira inicialização.

Para testar a IA sem esperar pelos participantes, rode `npm run llm:check -w apps/api` no seu computador com a mesma chave (o plano gratuito do Render não oferece terminal no servidor), ou envie um material de teste pela própria plataforma.

### 3.3 Plano gratuito × período do estudo

No plano gratuito, o serviço **hiberna depois de 15 minutos sem acessos**, e o acesso seguinte leva cerca de **um minuto** (o Render mostra uma tela de carregamento). Cada conta tem 750 horas gratuitas por mês ([Render](https://render.com/docs/free)).

Isso serve para o piloto, mas no estudo significa que quase toda sessão de estudo começaria com um minuto de espera — o que pode afetar justamente a adesão ao calendário e a nota de usabilidade (SUS) que estão sendo medidas. Durante as semanas de coleta, considere o tipo de instância pago mais barato (**US$ 7/mês** na [tabela de preços](https://render.com/pricing), 0,5 CPU e 512 MB), que fica sempre ligado:

1. No `render.yaml`, troque `plan: free` por `plan: 0.5c-512mb`.
2. Envie a alteração ao GitHub (`git commit` e `git push`); o Render aplica a mudança (é preciso ter um cartão cadastrado na conta).
3. Depois do estudo, volte para `plan: free`.

O Neon continua no plano gratuito: 0,5 GB de armazenamento e 100 horas de computação por mês ([Neon](https://neon.com/faqs/free-plan-limits-and-quotas)), com o banco hibernando após 5 minutos sem uso. A plataforma foi ajustada para isso: a verificação de saúde do Render (`/api/health/live`) não consulta o banco, então ele só fica acordado enquanto alguém usa a plataforma. Um estudo com 5 a 10 participantes fica bem abaixo desses limites.

Os dados ficam em servidores nos Estados Unidos (Render e Neon, região N. Virginia): informe isso no TCLE.

### 3.4 Cópias de segurança

O plano gratuito do Neon guarda apenas **6 horas de histórico** para restauração. Proteja os dados do estudo com cópias suas:

- **Toda semana e ao fim de cada etapa** (pré-teste, uso, pós-teste): baixe os CSVs na aba **Exportar dados** do painel da pesquisa. São os dados que entram na análise.
- **Cópia completa do banco** (opcional, exige as [ferramentas de cliente do PostgreSQL](https://www.postgresql.org/download/) no computador, na mesma versão do banco ou mais nova):

  ```bash
  pg_dump "COLE-AQUI-A-CONNECTION-STRING-DO-NEON" -Fc -f engrama-AAAA-MM-DD.dump
  ```

Guarde as cópias fora da hospedagem (no seu computador e em um serviço de nuvem).

### 3.5 Atualizações

A cada `git push` para a branch `main`, o Render publica a nova versão **depois que os testes automáticos do GitHub passarem** (`autoDeployTrigger: checksPass` no `render.yaml`); se falharem, a versão anterior continua no ar. Para publicar mesmo assim, use **Manual Deploy** no painel do Render.

Evite atualizar durante o período de uso do estudo, a não ser para corrigir falhas, e anote a data de cada atualização. Quem estiver com a plataforma aberta durante uma atualização pode ver o aviso “A plataforma foi atualizada”; a página se recarrega sozinha e as respostas já enviadas ficam salvas.

## 4. Servidor próprio (VPS) com Docker e HTTPS

Alternativa para quem prefere controle total (e nenhuma hibernação). Para 5 a 10 participantes, um servidor pequeno (1 vCPU, 1 a 2 GB de RAM) é suficiente: o trabalho pesado — gerar perguntas — é feito pelo provedor de IA.

### 4.1 Preparar o servidor

1. Contrate um servidor Linux (por exemplo, Ubuntu LTS) e aponte um domínio ou subdomínio (registro DNS do tipo A) para o IP dele, por exemplo `engrama.seudominio.com.br`.
2. Libere no firewall as portas **80** e **443** (e a 22, para SSH).
3. Instale o Docker com o Compose seguindo a [documentação oficial](https://docs.docker.com/engine/install/).

### 4.2 Configurar

Copie o projeto para o servidor (com `git clone` ou enviando o `.zip`) e, na pasta do projeto:

```bash
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # ou: openssl rand -base64 48
```

Edite o `.env` com os valores de produção:

```dotenv
JWT_SECRET=<valor gerado acima>
POSTGRES_PASSWORD=<uma senha forte>
DOMAIN=engrama.seudominio.com.br
CLIENT_ORIGIN=https://engrama.seudominio.com.br
COOKIE_SECURE=true
APP_PORT=127.0.0.1:3333

LLM_PROVIDER=openai            # ou anthropic, gemini, openai-compatible
LLM_API_KEY=<sua chave>
LLM_MODEL=<fixe o modelo usado no estudo>

RESEARCHER_EMAILS=seu-email@exemplo.com
INVITE_CODE=<código de convite do estudo>
REGISTRATION_OPEN=true
```

> Defina `POSTGRES_PASSWORD` **antes** da primeira inicialização: o PostgreSQL grava a senha ao criar o banco, e trocá-la depois exige alterá-la também dentro do banco.

### 4.3 Subir

```bash
docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build
```

- O arquivo `docker-compose.https.yml` acrescenta o [Caddy](https://caddyserver.com/), que obtém e renova sozinho o certificado HTTPS (Let's Encrypt) para o domínio do `.env` e repassa as requisições para a aplicação.
- As migrações do banco são aplicadas automaticamente na inicialização.
- Acesse `https://engrama.seudominio.com.br`, cadastre-se com o e-mail de pesquisador e confira o **Painel da pesquisa**.

Não rode o _seed_ de demonstração neste servidor: ele cria participantes fictícios que se misturariam aos dados do estudo.

Verifique a configuração da IA dentro do contêiner:

```bash
docker compose exec app node apps/api/dist/scripts/llm-check.js
```

### 4.4 Verificar o funcionamento

```bash
docker compose ps                    # estado dos serviços (app deve ficar "healthy")
docker compose logs -f app           # registros da aplicação
curl -s https://engrama.seudominio.com.br/api/health   # {"status":"ok","database":"ok","llm":{...}}
```

### 4.5 Cópias de segurança

O script `docker/backup.sh` gera um arquivo do banco em `backups/` e apaga os arquivos com mais de 30 dias:

```bash
sh docker/backup.sh
```

Agende uma cópia diária (por exemplo, às 3h) com `crontab -e`:

```cron
0 3 * * * cd /caminho/para/engrama && sh docker/backup.sh >> backups/backup.log 2>&1
```

Guarde cópias também **fora do servidor** (por exemplo, baixando-as periodicamente com `scp`). Para restaurar:

```bash
docker compose exec -T db pg_restore -U engrama -d engrama --clean --if-exists < backups/engrama-AAAA-MM-DD_HHMM.dump
```

Teste a restauração pelo menos uma vez antes do início do estudo.

### 4.6 Atualizar

```bash
sh docker/backup.sh                    # sempre faça uma cópia antes
git pull                               # ou copie a nova versão
docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build
```

As migrações novas são aplicadas na inicialização. As mesmas recomendações da seção 3.5 valem aqui: evite atualizar durante o período de uso e registre a data de cada atualização.

## 5. Rede local (sem domínio)

Para demonstrações ou um piloto presencial, basta um computador com Docker:

```bash
cp .env.example .env     # defina JWT_SECRET; mantenha COOKIE_SECURE=false
docker compose up -d --build
```

Os participantes na mesma rede acessam `http://IP-do-computador:3333`. Sem HTTPS, mantenha `COOKIE_SECURE=false`, senão o navegador não guarda o cookie de sessão e o login não funciona. Não use essa opção para o estudo remoto de três semanas: o computador precisaria ficar ligado e acessível o tempo todo.

## 6. Custos e limites da IA

- Cada geração registra os tokens usados (aba **Exportar dados**, arquivo `geracoes.csv`): com o piloto, dá para estimar o custo do estudo multiplicando pelo número de materiais esperado e consultando a tabela de preços do provedor.
- Configure um **limite de gastos** no painel do provedor de IA.
- Limites da plataforma: até 40 perguntas por pedido (`GENERATION_MAX_QUESTIONS`), 30 gerações por hora por usuário e 150 mil caracteres por material (`MATERIAL_MAX_CHARS`).
- A correção de respostas abertas também usa a IA; para economizar, defina `LLM_GRADING=heuristic` (correção por palavras-chave, menos precisa).

## 7. Solução de problemas

| Sintoma                                                        | Causa provável e solução                                                                                                                                                         |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O site leva cerca de 1 minuto para abrir (Render)              | O plano gratuito hibernou por falta de acesso. É o comportamento esperado; veja a seção 3.3.                                                                                     |
| O deploy no Render falha com “Configuração inválida”           | Alguma variável de ambiente está com valor inválido. Veja os registros (**Logs**) do serviço no Render e confira as variáveis em **Environment**.                                |
| Erro de conexão com o banco (Render + Neon)                    | A `DATABASE_URL` foi copiada incompleta ou o projeto do Neon esgotou as horas gratuitas do mês (veja o uso no painel do Neon).                                                   |
| Uma nova versão não foi publicada (Render)                     | Os testes do GitHub falharam (aba **Actions**). Corrija e envie de novo, ou use **Manual Deploy** no Render.                                                                    |
| `docker compose up` falha com “Defina JWT_SECRET”              | Falta o `JWT_SECRET` no `.env` (mínimo de 32 caracteres).                                                                                                                        |
| O login não funciona (volta para a tela de entrada)            | `COOKIE_SECURE=true` sem HTTPS. Use HTTPS ou `COOKIE_SECURE=false` em rede local.                                                                                                |
| O certificado HTTPS não é emitido (VPS)                        | O domínio não aponta para o servidor ou as portas 80/443 estão fechadas. Veja `docker compose logs caddy`.                                                                       |
| “Modo demonstração (sem IA)” aparece no menu                   | `LLM_PROVIDER` não configurado. Ajuste a variável (no `.env` ou no painel da hospedagem) e reinicie o serviço.                                                                    |
| A geração falha                                                | Chave inválida, modelo inexistente ou limite do provedor. Teste a chave com `npm run llm:check -w apps/api` e veja os registros do serviço.                                       |
| Participantes não conseguem se cadastrar                       | `REGISTRATION_OPEN=false` ou código de convite diferente de `INVITE_CODE`.                                                                                                       |
| “Muitas tentativas”                                            | Mais de 30 tentativas de login malsucedidas em 15 minutos a partir do mesmo IP. Aguarde alguns minutos.                                                                          |
| A porta 3333 está ocupada                                      | Defina outra em `APP_PORT` (ex.: `APP_PORT=3400`).                                                                                                                               |
| Horários de revisão estranhos                                  | O fuso é detectado no cadastro; o participante pode ajustá-lo, e também a hora de início do dia de estudo, em **Configurações**.                                                 |
