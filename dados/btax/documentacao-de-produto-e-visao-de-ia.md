# Btax — Documentação de Produto, Módulos e Visão de Aplicação de IA

> **Propósito deste documento:** Consolidar o conhecimento de negócio, produto, módulos, *features* e oportunidades de aplicação de Inteligência Artificial na **Btax**, servindo como base de contexto para agentes de IA e desenvolvedores que atuem no projeto.

---

## 1. O que é a Btax e Qual Problema Resolve

A **Btax** é uma plataforma **B2B SaaS** especializada em **gestão, auditoria e inteligência tributária**. Seu foco é transformar dados fiscais e operacionais complexos (notas fiscais, cadastros de produtos, regimes tributários, compras e vendas) em **visibilidade gerencial e apoio à tomada de decisão** para empresas, gestores financeiros, contadores e analistas fiscais.

### O Desafio de Experiência do Usuário (UX) na Plataforma
Por lidar com regras tributárias densas e múltiplas variáveis de negócio, a interpretação dos números na Btax exige contexto:
* Hoje, explicações sobre indicadores e telas ficam distribuídas em **ícones de informação** pontuais, e orientações iniciais ficam concentradas em **modais de *onboarding*** — elementos que muitas vezes são fechados rapidamente pelo usuário ou interrompem seu fluxo de trabalho.
* Além disso, usuários frequentemente têm dúvidas sobre **por que um número aparece de determinada forma** (se é efeito de um filtro ativo, do regime tributário configurado, de um anexo do Simples Nacional ou de produtos importados sem NCM).

**Visão de Produto com IA:** Evoluir a experiência da plataforma para um modelo **AI-First**, onde um **assistente conversacional contextualizado** atua como copiloto de navegação, *onboarding* e leitura analítica dentro da aplicação.

---

## 2. Módulos e Features da Plataforma

A Btax é organizada em módulos que cobrem desde o diagnóstico geral da operação até simulações de impacto tributário e oportunidades de ganho financeiro:

### 2.1. Dashboard (Visão Gerencial Consolidada)
* **O que faz:** Apresenta o panorama geral da operação fiscal importada na plataforma por meio de indicadores e gráficos gerenciais.
* **Características principais:**
  * Trabalha em **visão gerencial *AS IS*** (retrato da operação atual conforme os dados importados).
  * Responde dinamicamente aos filtros globais da tela (período/competência, CNPJ/filial, tipo de operação).
  * Serve como ponto de partida para identificar concentrações de carga tributária e navegar para análises mais detalhadas.

### 2.2. De/Para — Reforma Tributária (*AS IS* vs. *TO BE*)
* **O que faz:** Módulo dedicado à análise de transição da **Reforma Tributária**, comparando o cenário tributário atual (**AS IS**) com projeções do novo modelo (**TO BE**), contemplando tributos como **IBS** e **CBS**.
* **Features e nuances:**
  * Permite visualizar impactos comparativos por operação, produto ou segmento.
  * **Limite de escopo crítico:** Tem caráter **analítico e simulatório** com base nos dados e parâmetros disponíveis na plataforma — **não substitui apuração fiscal oficial** nem obrigações acessórias entregues ao Fisco.

### 2.3. Markup Multi Setor
* **O que faz:** Apoia a análise de formação de preço, carga tributária embutida e rentabilidade/margem por setor ou linha de atuação.
* **Features e nuances:**
  * Permite comparar visões de **valor bruto vs. valor líquido**, evidenciando o peso dos tributos na composição do preço e da margem.
  * Muito sensível aos parâmetros da empresa (regime, ramo de atuação, operações internas vs. interestaduais) e aos filtros aplicados na análise.

### 2.4. Análise de Fornecedor
* **O que faz:** Avalia o perfil tributário dos fornecedores e o impacto fiscal das compras realizadas pela empresa.
* **Features e nuances:**
  * Ajuda a enxergar como o regime tributário do fornecedor, a localização (compras internas vs. **interestaduais**) e o aproveitamento de créditos influenciam o custo efetivo de aquisição.

### 2.5. Classificação Tributária (Saneamento Cadastral)
* **O que faz:** Concentra a revisão e auditoria dos parâmetros fiscais dos itens/mercadorias cadastradas (como código **NCM**, CST/CSOSN, enquadramentos e alíquotas).
* **Features e nuances:**
  * É a base de qualidade de dados da plataforma: arquivos importados com **campos vazios** ou **produtos sem NCM** distorcem análises nos módulos gerenciais (*Dashboard*, *De/Para*, *Markup* e *Rentabilize*).

### 2.6. Rentabilize
* **O que faz:** Módulo voltado à identificação de oportunidades de eficiência tributária, otimização de margem e recuperação/economia potencial a partir do cruzamento das regras aplicáveis à operação.
* **Features e nuances:**
  * Direciona o usuário para ações práticas de revisão cadastral, ajuste de parâmetros ou avaliação de cenários com maior potencial de retorno.

---

## 3. Variáveis e Parametrizações que Moldam os Dados na Btax

Na Btax, os números exibidos nas telas nunca são estáticos: eles dependem diretamente da combinação entre **dados importados** e **parametrizações da empresa**. Qualquer agente de IA que atue sobre o domínio precisa considerar estas dimensões:

1. **Regime Tributário:** Simples Nacional, Lucro Presumido ou Lucro Real.
2. **Ramo / Área de Atuação:** Indústria, comércio, atacado, varejo ou serviços.
3. **Anexo do Simples Nacional:** Aplicável quando a empresa é optante pelo Simples, alterando faixas e composição tributária.
4. **Abrangência Geográfica da Operação:** Operações internas (mesma UF) vs. **interestaduais** (impacto de DIFAL, ST, alíquotas interestaduais e créditos).
5. **Filtros Ativos na Interface:** Competência/período selecionado, matriz/filiais (CNPJs), categorias de produto ou fornecedores filtrados.
6. **Completude da Importação:** Qualidade dos XMLs/arquivos importados, presença de NCM válido e preenchimento de cadastros auxiliares.

---

## 4. Onde e Como Pretendemos Aplicar Engenharia de IA na Btax

O objetivo na Btax **não** é usar um LLM para fazer contas tributárias "de cabeça", mas sim criar uma **camada de inteligência conversacional e contextual** acoplada ao produto. As frentes de aplicação mapeadas são:

### 4.1. Assistente Conversacional de Produto (Substituição de Modais e Tooltips Estáticos)
* **Aplicação:** Responder dúvidas diretamente no fluxo de trabalho do usuário sobre o que cada tela faz, como interpretar um indicador e quais os limites daquela análise (ex.: diferenciar visão gerencial bruta/líquida ou simulação *De/Para* de apuração oficial).
* **Técnicas aplicadas:**
  * **Fine-Tuning (QLoRA + LoRA):** Para internalizar o **tom consultivo**, a **concisão** das respostas (evitando textos longos estilo manual) e a postura transparente da Btax.
  * **RAG (Retrieval-Augmented Generation):** Para consultar documentação viva de produto, glossário de indicadores e regras de uso dos módulos, garantindo respostas ancoradas em conhecimento real.

### 4.2. Onboarding Guiado e Contextual (*In-App Copilot*)
* **Aplicação:** Conduzir novos usuários (ou usuários explorando um módulo pela primeira vez) em jornadas passo a passo — desde a conferência das parametrizações e importação até a leitura dos indicadores no *Dashboard*, *Classificação Tributária* e *Rentabilize*.
* **Técnicas aplicadas:**
  * **Contexto Estruturado de Tela:** Injetar no contexto do agente em qual módulo o usuário está naquele momento e quais filtros estão ativos.
  * **Memória de Sessão e Persistente:** Lembrar o que o usuário já perguntou na sessão e manter o estado da jornada de *onboarding* da conta/usuário (evitando repetir orientações já concluídas).

### 4.3. Diagnóstico Explicativo de Variações nos Dados ("Por que este número está assim?")
* **Aplicação:** Ajudar o usuário a entender variações nos indicadores apontando quais parâmetros, filtros ou pendências de importação (como itens sem NCM ou mudança de regime/anexo) explicam aquele comportamento.
* **Técnicas aplicadas:**
  * **Camada de Regras / Guardrails:** Impedir que o modelo invente alíquotas, calcule impostos sem base determinística ou dê parecer fiscal definitivo sem contexto.
  * **Integração com Metadados da Conta (Context Injection):** Passar ao agente os parâmetros reais configurados na empresa (regime, ramo, existência de itens sem NCM, filtros ativos) para que a explicação seja personalizada ao cenário real do cliente.

### 4.4. Escalonamento Seguro para Suporte e Especialistas Fiscais
* **Aplicação:** Reconhecer quando uma dúvida foge do escopo da plataforma, envolve um caso tributário altamente específico ou exige análise humana, acionando um *fallback* claro e direcionando para o suporte ou consultoria fiscal da Btax.
* **Técnicas aplicadas:**
  * **Guardrails de Escopo e Confiança:** Políticas explícitas de recusa fundamentada ("não tenho base suficiente para afirmar isso com segurança") para eliminar alucinações em um domínio onde erro fiscal gera risco financeiro.

---

## 5. Diretrizes de Comportamento para Agentes que Trabalharem neste Projeto

Ao propor arquiteturas, prompts, fluxos de memória, pipelines RAG ou testes para a Btax, considere sempre:

1. **Separação clara entre Determinístico e Generativo:** Cálculos tributários, cruzamentos fiscais e regras legais exatas pertencem ao backend/motor da Btax; o LLM atua na **interface cognitiva** (explicar, guiar, contextualizar, diagnosticar dependências e resumir).
2. **Concisão e Clareza:** Respostas devem ser diretas, acionáveis e em linguagem acessível ao gestor ou analista fiscal, sem verborragia.
3. **Rigor contra Alucinação:** Em domínio tributário, é preferível apontar quais parâmetros precisam ser verificados na tela ou encaminhar ao suporte do que supor uma regra não confirmada na base de conhecimento.