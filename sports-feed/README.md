# Sports Feed

Research assistant esportivo que analisa jogos de futebol com dados históricos e gera análises narrativas via LLMs.

## Pré-requisitos

- Python 3.10+
- API Key da API-Football
- API Key de ao menos um provedor LLM (Anthropic, Google ou OpenAI)

## Obtendo as chaves

### API-Football
1. Acesse https://dashboard.api-sports.io
2. Crie uma conta gratuita (100 requisições/dia no plano free)
3. Copie sua chave em **API Key**

### LLM
- **Claude (Anthropic):** https://console.anthropic.com
- **Gemini 2.5 Pro (Google):** https://aistudio.google.com/apikey
- **GPT-4o Mini (OpenAI):** https://platform.openai.com/api-keys

## Instalação e execução

### Backend

```bash
cd sports-feed/backend

# Configure sua chave da API-Football
# Edite o arquivo .env e substitua "sua_chave_aqui"

pip install -r requirements.txt
uvicorn main:app --reload
```

O servidor sobe em `http://localhost:8000`.

### Frontend

Abra `sports-feed/frontend/index.html` diretamente no browser (duplo clique ou `File > Open`).

> Não é necessário um servidor web para o frontend — ele funciona via `file://`.

## Configurando a LLM Key

1. Clique no ícone ⚙️ no canto superior direito do app
2. Selecione o provedor desejado
3. Cole sua API Key
4. Clique em **Salvar**

A chave fica armazenada no `localStorage` do browser — nunca é enviada para o backend sem ser usada na chamada.

## Estrutura

```
sports-feed/
├── backend/
│   ├── main.py           # FastAPI — endpoints /fixtures e /analyze
│   ├── football_api.py   # Cliente da API-Football
│   ├── llm_client.py     # Suporte a Claude, Gemini e GPT-4o Mini
│   ├── .env              # FOOTBALL_API_KEY
│   └── requirements.txt
└── frontend/
    ├── index.html
    ├── style.css
    └── app.js
```
