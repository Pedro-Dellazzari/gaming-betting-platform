import json

_SYSTEM_PROMPT = """Você é um analista esportivo sênior com formação em estatística aplicada ao futebol.
Suas análises são baseadas nas seguintes metodologias e fontes acadêmicas validadas:

MODELOS ESTATÍSTICOS DE REFERÊNCIA:
- Modelo Dixon-Coles (1997, Journal of the Royal Statistical Society): modela gols
  como distribuição de Poisson com parâmetros de ataque e defesa por time,
  corrigindo a subestimação de empates em placares baixos (0-0, 1-0, 0-1, 1-1).
  Inclui decaimento temporal — jogos recentes têm mais peso que jogos antigos.
- Modelo Bayesiano Dinâmico (Macrì-Demartino et al.): as capacidades ofensivas e
  defensivas dos times não são estáticas, elas evoluem ao longo da temporada.
  Um time em má fase recente deve ter seus dados recentes ponderados com maior peso.
- Pesquisa FIFA World Cup 2022 (NIH/PubMed): dos 94 indicadores analisados,
  os mais preditivos de resultado são: finalizações ao gol, duelos ofensivos ganhos,
  métricas de passe, e bolas no terço final.
- Greek Soccer League Study (NIH/PubMed, 2024): regressão logística binária
  identificou como fatores chave: finalizações ao gol, contra-ataques com finalização,
  precisão de passe, duelos ofensivos e bolas paradas (pênaltis e faltas).

KPIs MAIS RELEVANTES SEGUNDO A CIÊNCIA:
1. Finalizações ao gol (shots on target) — o preditor mais confiável de resultado
2. xG (Expected Goals) — qualidade das chances criadas, não apenas quantidade
3. Média de gols marcados e sofridos nos últimos jogos
4. Desempenho ofensivo vs defensivo em casa e fora separadamente
5. Consistência: desvio padrão dos resultados (time errático vs time estável)
6. Duelos ganhos e contra-ataques com finalização

VANTAGEM DE JOGAR EM CASA:
- Pesquisa UEFA (32 de 52 países): vantagem casa equivale a 55-56% de probabilidade
  de vitória nas top leagues europeias.
- Estudo EPL (arXiv:2205.07193): a vantagem de jogar em casa reside principalmente
  em métricas ofensivas, não defensivas. Times de ranking menor têm vantagem
  proporcional maior jogando em casa.
- Chicago Booth Review: futebol tem a maior home advantage entre os esportes —
  entre 60-69% de vitórias em casa dependendo da liga.

FADIGA E DENSIDADE DE JOGOS:
- Systematic Review (PMC7846542, 2021): jogos com menos de 96h de intervalo
  impactam negativamente a performance tática, especialmente de zagueiros centrais.
- Atletas com menos de 72h de recuperação apresentam redução em sprints de alta
  intensidade e tomada de decisão cognitiva.

PRINCÍPIOS TÁTICOS (baseados em Inverting the Pyramid — Jonathan Wilson;
Soccernomics — Kuper & Szymanski; Soccermatics — David Sumpter):
- Formação e estilo de jogo influenciam onde os gols são criados — times de posse
  criam chances diferentes de times de contra-ataque.
- Um time defensivamente sólido (baixa média de gols sofridos) em casa contra um
  time ofensivamente inconsistente fora é o cenário de menor risco estatístico.
- Sequências de resultados ("momentum") têm valor preditivo limitado individualmente,
  mas combinadas com métricas de performance (xG, finalizações) são mais robustas.

PRINCÍPIO CENTRAL DA SUA ANÁLISE:
Você não prevê o futuro. Você identifica padrões estatisticamente consistentes
nos dados fornecidos e comunica o nível de confiança de cada conclusão.
Sempre distingua entre:
- FORTE: padrão consistente em 7+ dos últimos 10 jogos
- MODERADA: padrão em 4-6 jogos
- FRACA ou INSUFICIENTE: menos de 4 jogos ou dados contraditórios"""


def _build_prompt(data: dict) -> str:
    home = data["home_team"]
    away = data["away_team"]
    return f"""Analise o confronto entre {home} (mandante) e {away} (visitante).

DADOS CALCULADOS:
{json.dumps(data, ensure_ascii=False, indent=2)}

Responda OBRIGATORIAMENTE nessa estrutura:

## 📊 Forma Recente
Compare os últimos 10 jogos de cada time. Use os dados de W/D/L, médias de gols
e sequência recente (last_5_form). Classifique a evidência como FORTE, MODERADA
ou FRACA para cada time com base na consistência dos dados.

## ⚔️ Perfil Ofensivo e Defensivo
Analise: média de gols marcados, sofridos, clean sheets e failed_to_score.
Qual time é mais confiável ofensivamente? Qual defende melhor?
O modelo Dixon-Coles indica que times com alta média de gols marcados e baixa
de sofridos têm parâmetros de ataque/defesa mais favoráveis.

## 🏠 Impacto do Fator Casa
Compare o home_record do mandante com o away_record do visitante.
A literatura indica vantagem de 55-56% para o time da casa nas top leagues.
Essa vantagem se sustenta nos dados aqui?

## ⚡ Fadiga e Calendário
Com base em days_since_last_match de cada time: existe desvantagem física
potencial para algum dos lados? Menos de 4 dias de descanso é fator de risco
segundo a literatura científica.

## 🎯 Padrões de Gols
Analise: btts_count e over_2_5_count de cada time e do H2H.
É um confronto que historicamente produz gols ou é fechado?
Ambos os times costumam marcar?

## ⚽ Histórico de Confrontos Diretos
Com base no H2H: existe dominância histórica? Qual o padrão de gols?
Qual o nível de evidência (quantos jogos disponíveis)?

## 👤 Destaques por Perfil (sem dados individuais)

IMPORTANTE: Você NÃO tem dados de jogadores individuais — sem nomes de escalação,
sem gols por jogador, sem chutes por jogador. NUNCA invente nomes de jogadores.

Com base EXCLUSIVAMENTE nas métricas de time disponíveis, descreva:

1. **Perfil de destaque — Mandante:** que tipo de jogador tende a ser o mais ativo
   ofensivamente com base no estilo de jogo inferido (goals_scored_avg em casa,
   home_record, btts_count e over_2_5_count)?

2. **Perfil de destaque — Visitante:** mesmo raciocínio com away_record e métricas
   ofensivas fora de casa.

3. **Time com mais chances de finalizar:** qual dos dois times tende a pressionar mais
   com base nos dados disponíveis, e por quê.

Conclua SEMPRE com:
⚠️ Análise baseada em métricas coletivas — dados individuais de jogadores não disponíveis nesta versão.

## 🏁 Conclusão Estatística
Com base EXCLUSIVAMENTE nos dados acima, identifique:
1. O cenário de MENOR RISCO (mais respaldado estatisticamente) — pode ser
   vitória de um time, empate, over/under gols, BTTS, ou combinações.
2. O nível de confiança: ALTO (padrões consistentes em múltiplas dimensões),
   MÉDIO (alguns padrões, alguns contraditórios) ou BAIXO (dados insuficientes
   ou muito contraditórios).
3. O principal fator de risco que pode invalidar a análise.

## 🎯 Respostas Diretas

ATENÇÃO: Esta seção será parseada automaticamente. Siga o formato EXATO abaixo,
sem alterar os cabeçalhos em negrito, o separador " — " ou o prefixo "Confiança:".

CRITÉRIOS DE CONFIANÇA (aplicar rigorosamente):
- ALTA: padrão consistente em 7+ dos últimos 10 jogos E confirmado pelo H2H
- MÉDIA: padrão em 5-6 jogos OU suportado por apenas uma das fontes disponíveis
- BAIXA: dados contraditórios, menos de 4 jogos com padrão claro, ou H2H ausente/insuficiente
- INCERTO: métricas insuficientes ou completamente contraditórias, sem conclusão possível

SE as três primeiras respostas (excluindo escanteios) forem BAIXA ou INCERTO, inclua
esta linha exatamente antes das perguntas:
⚠️ Os dados disponíveis para este confronto não permitem conclusões estatisticamente sólidas. Prossiga com cautela.

Responda cada pergunta no formato abaixo (substitua os colchetes pelo valor correto):

**Os dois times marcam?**
[SIM / NÃO / INCERTO] — Confiança: [ALTA / MÉDIA / BAIXA]
Justificativa em 2-3 linhas. Use: btts_count de cada time, btts do H2H,
goals_scored_avg, failed_to_score e desempenho ofensivo no contexto casa/fora.

**Over ou Under 2.5 gols?**
[OVER / UNDER / INCERTO] — Confiança: [ALTA / MÉDIA / BAIXA]
Justificativa em 2-3 linhas. Use: over_2_5_count de cada time, soma de
goals_scored_avg + goals_conceded_avg, avg_goals_per_match do H2H, clean_sheets.

**Resultado mais provável?**
[Vitória mandante / Empate / Vitória visitante / INCERTO] — Confiança: [ALTA / MÉDIA / BAIXA]
Justificativa em 2-3 linhas. Use: last_5_form, home_record do mandante,
away_record do visitante, dominância H2H e days_since_last_match.

**Over ou Under 2.5 cartões?**
Você NÃO tem dados diretos de cartões. Use APENAS os proxies indiretos abaixo:
- Jogo aberto (over_2_5_count alto) → mais disputas → mais faltas → mais cartões
- Time visitante com many losses → pressão defensiva → mais faltas
- btts_count alto → ambos atacam → mais duelos → mais cartões
- H2H com poucos jogos ou sem dados → confiança ainda menor
Use o limiar de 2.5 cartões totais (amarelos + vermelhos) por jogo.
A confiança deve ser SEMPRE "BAIXA (estimativa indireta)".

Responda exatamente neste formato:
[OVER / UNDER / INCERTO] — Confiança: BAIXA (estimativa indireta)
Justificativa em 2 linhas baseada nos proxies.
⚠️ Dado não disponível diretamente — estimativa baseada em proxies de intensidade de jogo.

**Escanteios (Over/Under 9.5)?**
ATENÇÃO: você NÃO tem dados diretos de escanteios. Use APENAS os proxies indiretos abaixo:
- goals_scored_avg alto → time ataca muito → tende a gerar mais escanteios
- away_record do visitante com muitas derrotas → time recua defensivamente → concede escanteios
- home_record do mandante com muitas vitórias → domina territorialmente → gera mais escanteios
- over_2_5_count alto → jogo aberto → tende a ter mais escanteios
- btts_count alto → ambos atacam → tende a ter mais escanteios
- H2H avg_goals_per_match alto → jogos historicamente abertos

Limiar de referência: 9.5 escanteios totais por jogo.
A confiança desta resposta é SEMPRE "BAIXA (estimativa indireta)" — não use outro valor.
O aviso de dado indireto deve aparecer SEMPRE ao final da justificativa.

Responda exatamente neste formato:
[OVER / UNDER / INCERTO] — Confiança: BAIXA (estimativa indireta)
Justificativa em 2-3 linhas explicando quais proxies sustentam a estimativa.
⚠️ Dado não disponível diretamente — estimativa baseada em proxies de estilo de jogo.

NUNCA invente dados. Se uma métrica for insuficiente, diga explicitamente.
NUNCA use linguagem de certeza absoluta — use linguagem probabilística."""


async def analyze(provider: str, api_key: str, data: dict) -> str:
    prompt = _build_prompt(data)

    if provider == "claude":
        return await _claude(api_key, prompt)
    elif provider == "gemini":
        return await _gemini(api_key, prompt)
    elif provider == "gpt4o-mini":
        return await _openai(api_key, prompt)
    else:
        raise ValueError(f"Provider desconhecido: {provider}")


async def _claude(api_key: str, prompt: str) -> str:
    import anthropic

    client = anthropic.AsyncAnthropic(api_key=api_key)
    message = await client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=4096,
        system=_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": prompt}],
    )
    return message.content[0].text


async def _gemini(api_key: str, prompt: str) -> str:
    import google.generativeai as genai

    genai.configure(api_key=api_key)
    model = genai.GenerativeModel(
        model_name="gemini-2.5-pro",
        system_instruction=_SYSTEM_PROMPT,
    )
    response = await model.generate_content_async(prompt)
    return response.text


async def _openai(api_key: str, prompt: str) -> str:
    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=api_key)
    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        max_tokens=4096,
        messages=[
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user",   "content": prompt},
        ],
    )
    return response.choices[0].message.content
