# Justificativa do Caso de Uso e Avaliação Quantitativa — Assistente Btax

**Disciplina:** Criação de Modelo Fine-tuned em Domínio Específico (Módulo 03 — Disciplina 04)  
**Domínio / Produto:** Btax (Plataforma B2B SaaS — Gestão e Inteligência Tributária)  
**Modelo Base e Técnica:** `Qwen/Qwen2.5-1.5B-Instruct` com QLoRA + LoRA (Google Colab — GPU T4)

---

## 1. Contexto e Escolha do Domínio

Este projeto aplica *fine-tuning* em um cenário real da **Btax**, plataforma B2B SaaS voltada à gestão, auditoria e inteligência tributária, com foco no assistente conversacional integrado à aplicação.

Na plataforma, informações explicativas sobre telas e indicadores costumam ficar em elementos pontuais de interface (como ícones de informação), enquanto orientações iniciais ficam concentradas em modais de *onboarding* — formatos que muitas vezes são fechados sem leitura ou interrompem o fluxo do usuário. Trazer essa experiência para um assistente em formato de conversa permite orientar o usuário de forma gradual, contextualizada e mais natural durante o uso da plataforma.

---

## 2. Dataset e Taxonomia (`btax_dataset.parquet`)

Foi construído um conjunto de **50 exemplos** (`btax_dataset.parquet`), curado e anonimizado a partir de cenários reais da plataforma, interações/feedbacks e validação de conhecimento fiscal, dividido em três categorias:

* **`informativo`:** explica o propósito das telas e módulos (como *Dashboard*, *De/Para*, *Markup Multi Setor*, *Análise de Fornecedor*, *Classificação Tributária* e *Rentabilize*), o significado dos indicadores e os limites de escopo (como visão gerencial *AS IS* em valor bruto vs. apuração oficial ou simulação de Reforma Tributária).
* **`dados`:** esclarece como parametrizações, filtros, importações e lacunas cadastrais podem influenciar os dados e leituras exibidas (como regime tributário, ramo/área de atuação, anexo do Simples Nacional, operações interestaduais, filtros ativos e campos vazios/sem NCM).
* **`guia`:** oferece orientação prática e passo a passo de *onboarding* e navegação entre páginas da plataforma, em tom conversacional.

---

## 3. Justificativa para o Fine-Tuning (QLoRA + LoRA) vs. Outras Camadas

A decisão de aplicar **fine-tuning com QLoRA + LoRA** baseia-se na separação de responsabilidades da arquitetura:

* **O que o fine-tuning atende bem:** internalizar o **tom consultivo e conversacional da Btax**, a **concisão** das respostas (evitando explicações longas no estilo de modal/manual), a **estrutura de orientação passo a passo** e a **postura de cautela/transparência** sem depender de repetir longas instruções de estilo a cada chamada.
* **O que NÃO deve ficar gravado nos pesos do modelo:** cálculos matemáticos exatos, regras tributárias dinâmicas que mudam conforme parâmetros escolhidos na plataforma (regime tributário, ramo de atuação, anexo do Simples Nacional, operações interestaduais, importações e filtros ativos) e informações operacionais sujeitas a atualização contínua. Esses pontos devem ser tratados por lógica determinística, contexto dinâmico / RAG e validação humana (como especialistas fiscais) quando aplicável.

---

## 4. Avaliação Quantitativa (Base vs. Tuned nos 50 Exemplos)

A avaliação comparou o modelo base (`disable_adapter`) com o modelo após o ajuste fino via LoRA sobre os **50 exemplos** (`avaliacao_btax_50.csv` e `metricas_btax_50.csv`), considerando aderência lexical aos termos/ações da categoria e similaridade de extensão em relação às respostas esperadas:

### Resumo Geral

| Métrica | Modelo Base | Modelo Tuned (QLoRA + LoRA) |
| :--- | :---: | :---: |
| **Score Médio (0–100)** | `23.12` | `36.51` |
| **Cobertura Média de Termos-Chave (%)** | `16.28%` | `10.60%` |
| **Tamanho Médio (caracteres)** | `849.9` | `321.70` |
| **Casos em que Tuned superou Base (%)** | `-` | `90.00%` |

### Médias por Categoria

| Categoria | Score Base | Score Tuned | Delta Score | Tamanho Base (chars) | Tamanho Tuned (chars) | Tamanho Esperado (chars) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`dados`** | `22.73` | `38.55` | `+15.82` | `871.06` | `325.44` | `292.94` |
| **`guia`** | `26.19` | `37.01` | `+10.82` | `860.83` | `364.06` | `281.89` |
| **`informativo`** | `20.05` | `33.91` | `+13.86` | `816.44` | `270.44` | `254.56` |

### Análise dos Resultados

* **Ganho consistente de score e concisão:** o modelo tunado superou a base em **90,00%** dos exemplos e elevou o score médio em todas as categorias (`dados`: `+15,82`, `informativo`: `+13,86` e `guia`: `+10,82`), aproximando o tamanho médio das respostas (`321,70` caracteres) do padrão esperado na base (`~274,7` caracteres) em comparação às respostas longas da base (`849,9` caracteres).
* **Leitura crítica da cobertura lexical:** a cobertura literal de palavras-chave caiu de `16,28%` para `10,60%` após o *fine-tuning*. Isso reflete respostas mais curtas e diretas (enquanto o texto extenso da base aumentava a chance de coincidência lexical por volume) e o uso de formulações/sinônimos que uma checagem exata de *substrings* não captura integralmente — indicando a importância de complementar métricas lexicais com avaliações semânticas e validação humana.

---

### Casos sem ganho e erros factuais

Em 5 dos 50 exemplos (10%) o modelo tunado não superou a base: `BTAX-06`, `BTAX-10`, `BTAX-21`, `BTAX-42` e `BTAX-46`. Lendo as respostas em `avaliacao_btax_50.csv`, as causas são de dois tipos.

#### 1. Limitação da métrica (a resposta não piorou de fato)

| Caso | O que aconteceu |
| :--- | :--- |
| `BTAX-42` (−11,97) | A resposta tunada está correta ("Não, mas ajudo explicando as informações…"). Ela é curta (135 vs. 297 caracteres esperados) e não usa nenhuma palavra-chave da lista de `informativo`. A métrica lexical penaliza uma resposta semanticamente adequada. |
| `BTAX-10` (−3,13) | Resposta vaga e curta demais (187 vs. 347). Não propõe a ordem de leitura esperada (totais → NCMs → UFs → módulo específico). |

#### 2. Erro factual (alucinação sobre o comportamento da plataforma)

| Caso | O que aconteceu |
| :--- | :--- |
| `BTAX-46` (−5,21) | Afirma que "o sistema monitora as mudanças automaticamente", mas o correto é atualizar a parametrização e reprocessar a análise. |
| `BTAX-06` (−1,09) | Atribui a variação a uma "descrição fiscal alterada manualmente" e não cita o anexo do Simples Nacional nem o faturamento configurado. |
| `BTAX-21` (−4,03) | Inventa passos de interface ("ícone Importar no canto superior direito", "categoria Produtos, Serviços ou ICMS") e volta a ser prolixo (841 caracteres). |

O mesmo problema aparece em casos com **delta positivo**. No `BTAX-01` (+26,52), o modelo tunado diz que o Dashboard mostra o "valor líquido total", quando a resposta esperada é **valores brutos (AS IS)**. O score sobe porque a resposta ficou concisa e cita termos do domínio, mas o fato está errado.

**Conclusão para a arquitetura:** o *fine-tuning* resolveu bem **tom e concisão** (o tamanho caiu de 849,9 para 321,7 caracteres), mas **não garante fatos**. Uma métrica lexical e de tamanho também não detecta esses erros. Por isso, no capstone final o modelo tunado é usado apenas como gerador de estilo e sempre recebe o contexto recuperado por RAG (base de conhecimento da Btax). Ele fica sujeito às guardas determinísticas e à autocrítica. A avaliação passa a verificar o conteúdo contra a fonte, e não só termos e tamanho.

---

## 5. Artefatos da Entrega

* `btax_dataset.parquet`: os 50 exemplos estruturados da Btax. Colunas: `id`, `categoria`, `contexto_plataforma`, `pergunta`, `resposta_esperada`. Distribuição: 16 `informativo`, 16 `dados`, 18 `guia`.
* `avaliacao_btax_50.csv`: respostas completas por exemplo (`resposta_esperada`, `resposta_base` e `resposta_tuned`).
* `metricas_btax_50.csv`: métricas por exemplo (cobertura, tamanho, score e delta).
* `coders_university_m3d4_fine_tuning.ipynb`: notebook do Google Colab com dataset, *baseline*, treinamento QLoRA + LoRA, comparação e avaliação quantitativa.
* `recalcular_metricas.py`: recalcula as métricas a partir do CSV sem GPU, para conferência.
* `converter_para_ollama.ipynb` e `ollama/Modelfile`: levam o adaptador ao modelo servido localmente pelo Ollama (seção 7).
* `avaliacao_btax_50_ollama.csv`: os mesmos 50 exemplos respondidos pelo modelo **como servido** no Ollama (seção 7.4), no formato de `avaliacao_btax_50.csv`, mais a coluna `resposta_tuned_d4` para comparação.

O adaptador LoRA treinado (`lora-btax-adapter.zip`, gerado pela célula [6]) **não está versionado**, porque é um binário de treinamento. Ele é recriado executando as células [0] a [6].

---

## 6. Como Reproduzir

### 6.1. Conferir as métricas sem GPU (qualquer máquina com Python 3)

```bash
python3 fine-tuning/recalcular_metricas.py --conferir
```

O script recalcula as métricas a partir de `avaliacao_btax_50.csv`, com as mesmas palavras-chave e a mesma fórmula da célula [8]. Depois compara o resultado com `metricas_btax_50.csv`. A saída esperada reproduz as tabelas da seção 4 e termina com `Confere com metricas_btax_50.csv (50/50 ids).`

### 6.2. Reexecutar o treinamento e a avaliação (Google Colab, GPU T4)

1. Abra `coders_university_m3d4_fine_tuning.ipynb` no Colab e selecione **Ambiente de execução → GPU T4**.
2. Instale as dependências, porque o notebook não fixa versões:

   ```python
   !pip install -q transformers peft trl bitsandbytes datasets accelerate
   ```

3. Execute as células em ordem:

| Célula | O que faz | Saída |
| :---: | :--- | :--- |
| [0] | Monta os 50 exemplos e grava o parquet. Também é possível enviar o `btax_dataset.parquet` versionado para `/content` e pular esta célula. | `btax_dataset.parquet` |
| [1] | Carrega o parquet com `datasets` | `Dataset(num_rows: 50)` |
| [2] | Converte para o formato de chat (system + `[Categoria \| Contexto]` + pergunta → resposta esperada) | `dataset_chat` |
| [3] | Carrega `Qwen/Qwen2.5-1.5B-Instruct` em 4 bits (NF4) | modelo base quantizado |
| [4] | Gera o *baseline* (geração determinística, `do_sample=False`, 220 tokens) | resposta base do BTAX-01 |
| [5] | Treina com QLoRA + LoRA: `r=16`, `alpha=32`, `dropout=0.05`, alvos `q/k/v/o_proj`, 3 épocas, lr `2e-4`, batch 2 × acumulação 2, `max_length=512` | `./lora-btax-adapter` (4,36 M parâmetros treináveis, 0,28%) |
| [6] | Compacta e baixa o adaptador | `lora-btax-adapter.zip` |
| [7] | Gera base (`disable_adapter`) e tuned para os 50 exemplos | `avaliacao_btax_50.csv` |
| [8] | Calcula as métricas e os resumos | `metricas_btax_50.csv` |

A geração usa `do_sample=False`, então a avaliação é determinística para um mesmo adaptador. Já o treinamento não fixa *seed*, e uma nova execução pode produzir um adaptador e respostas ligeiramente diferentes. Os CSVs versionados são o registro oficial desta entrega.

---

## 7. Servir o Modelo via Ollama

O capstone final usa o modelo ajustado como provedor alternativo do copiloto, servido localmente pelo [Ollama](https://ollama.com). O caminho é: adaptador LoRA → fundido no modelo base → GGUF Q8_0 → `ollama create`.

### 7.1. Conversão (Google Colab)

1. Abra [`converter_para_ollama.ipynb`](converter_para_ollama.ipynb) no Colab, com *Runtime › Change runtime type › T4 GPU*.
2. Na célula [2], envie `lora-btax-adapter.zip` (gerado pela célula [6] da D4), `btax_dataset.parquet` e `avaliacao_btax_50.csv` (desta pasta).
3. Execute as células em ordem:

| Célula | O que faz | Saída |
| :---: | :--- | :--- |
| [1] | Instala `peft` e baixa o conversor do llama.cpp | — |
| [2] | Recebe os arquivos e extrai o adaptador | `lora-btax-adapter/` |
| [3] | Confere base, `r`, `alpha`, `dropout` e alvos do adaptador | sha256 dos pesos |
| [4] | Aplica o LoRA sobre a base em fp16 e funde (`merge_and_unload`) | `btax-qwen-merged/` (~3,1 GB) |
| [5] | Paridade: gera BTAX-01, 06, 10, 21, 42 e 46 com o modelo fundido e compara com `resposta_tuned` da avaliação | tabela de similaridade |
| [6] | Converte para GGUF Q8_0 com `convert_hf_to_gguf.py` | `btax-qwen-ft-q8_0.gguf` (~1,6 GB) + sha256 |
| [7] | Copia para o Google Drive (`Meu Drive/btax/`) ou baixa pelo navegador | — |

**Por que a paridade não é exata:** na avaliação da D4, o adaptador rodava sobre a base quantizada em 4 bits (NF4, QLoRA). Para servir o modelo, o adaptador é fundido na base em fp16, a precisão original do Qwen. Fundir sobre a base em 4 bits gravaria o erro da quantização nos pesos. Por isso o modelo servido é equivalente ao avaliado, mas não idêntico. A célula [5] mede quanto as respostas mudam.

**Por que Q8_0:** com 1,5 B de parâmetros, o Q8_0 reduz o modelo de ~3,1 GB para ~1,6 GB com perda desprezível e cabe com folga numa GPU de 6 GB. Quantizações de 4 bits economizam pouco nesse tamanho e degradam mais um modelo pequeno.

### 7.2. Execução local

```bash
curl -fsSL https://ollama.com/install.sh | sh          # instala o Ollama (Linux/WSL)
cp ~/Downloads/btax-qwen-ft-q8_0.gguf fine-tuning/ollama/   # o .gguf não é versionado
sha256sum fine-tuning/ollama/btax-qwen-ft-q8_0.gguf     # confira com a célula [6]; o arquivo usado na entrega tem
                                                        # 492d6e733444279a736592fc63977675a64602ec81318a8154391210ac6afea5 (1.646.572.704 bytes)
cd fine-tuning/ollama && ollama create btax-qwen-ft -f Modelfile
ollama run btax-qwen-ft "[Categoria: informativo | Contexto: Dashboard]
Para que serve a tela de Dashboard e o que os números dela representam?"
```

O [`Modelfile`](ollama/Modelfile) reproduz as condições da avaliação:

* template ChatML, o mesmo chat template do Qwen2.5 usado no treino (o Ollama 0.40 usa o template embutido no GGUF, que é idêntico);
* o system prompt do treino como padrão;
* geração determinística (`temperature 0`, `repeat_penalty 1.0`);
* parada nos tokens `<|im_end|>` e `<|endoftext|>`.

O `num_ctx 8192` existe para o uso com RAG no copiloto. Nesse uso, o prompt traz regras e documentos e fica bem maior que os 512 tokens vistos no treino, uma condição fora da distribuição que a avaliação do capstone mede.


### 7.3. Uso no copiloto

O copiloto escolhe o provedor do **gerador**, o papel que escreve a resposta ao usuário, pela variável `CHAT_PROVIDER`:

```bash
CHAT_PROVIDER=ollama npm run chat -- --conta 1001 --debug    # gerador: btax-qwen-ft no Ollama
npm run chat -- --conta 1001 --debug                         # gerador: gemini-3.1-flash-lite (padrão)
```

Só o gerador muda. O resto do pipeline continua igual nos dois casos:

* **embeddings e busca:** `gemini-embedding-001`, com a mesma base vetorial e o mesmo threshold calibrado;
* **auditor da autocrítica, resumo da janela e extrator de memória:** sempre no Gemini (`AUDITOR_MODEL`). Os três precisam devolver JSON ou seguir instruções longas, e um modelo de 1.5B não sustenta isso;
* **guardas de entrada e saída, fontes e ressalvas:** código determinístico, independente do modelo.

Por isso a comparação do capstone isola o efeito do modelo que escreve a resposta. A chave das gravações (`LLM_MODE=record`) inclui o nome do modelo, então respostas do Gemini e do modelo fine-tuned ficam em fixtures distintas.

### 7.4. Avaliação do modelo servido

O modelo servido não é numericamente o mesmo avaliado na seção 4. Na D4, o adaptador rodou sobre a base quantizada em 4 bits (NF4). Para servir, ele foi fundido na base em fp16 e convertido para Q8_0. A célula [5] da conversão comparou seis respostas, e **nenhuma saiu idêntica**:

| Exemplo | Similaridade com a resposta da D4 (`difflib`) |
| :--- | :---: |
| `BTAX-01` | 0,12 |
| `BTAX-06` | 0,18 |
| `BTAX-10` | 0,26 |
| `BTAX-21` | 0,09 |
| `BTAX-42` | 0,47 |
| `BTAX-46` | 0,32 |

A geração é gulosa: basta um token diferente no começo para o restante da resposta seguir outro caminho. A similaridade de caracteres, além disso, pune até paráfrases corretas. Por isso as métricas da seção 4 não valem automaticamente para o modelo servido, e ele foi reavaliado nos mesmos 50 exemplos, com o mesmo prompt (system do treino e `[Categoria | Contexto]`), geração gulosa de até 220 tokens e a mesma fórmula de score:

```bash
npm run ft:avaliar-servido      # requer o Ollama com btax-qwen-ft; grava avaliacao_btax_50_ollama.csv
python3 fine-tuning/recalcular_metricas.py --arquivo fine-tuning/avaliacao_btax_50_ollama.csv
```

| Métrica | Base (D4) | Tuned avaliado na D4 (NF4) | Tuned servido (Ollama, Q8_0) |
| :--- | :---: | :---: | :---: |
| Score médio (0–100) | 23,12 | 36,51 | 37,09 |
| Cobertura média de termos-chave | 16,28% | 10,60% | 12,20% |
| Tamanho médio (caracteres) | 849,9 | 321,7 | 374,3 |
| Superou a base | – | 90% | 84% |
| Score `informativo` / `dados` / `guia` | 20,05 / 22,73 / 26,19 | 33,91 / 38,55 / 37,01 | 37,33 / 39,20 / 35,00 |
| Similaridade média com as respostas da D4 | – | – | 0,16 (0/50 idênticas) |

**No agregado, o ganho se manteve.** O score ficou praticamente igual (37,09 contra 36,51), e as respostas continuam concisas e no tom da Btax. **Os casos individuais mudaram.** Os casos sem ganho passaram a ser `BTAX-06`, `11`, `23`, `24`, `25`, `36`, `38` e `44`, e 7 respostas atingiram o limite de 220 tokens.

O **padrão de erro factual se repete** no modelo servido:

| Caso | Resposta do modelo servido |
| :--- | :--- |
| `BTAX-46` | A mesma alucinação da D4: "o sistema monitora automaticamente as mudanças". O correto é atualizar a parametrização e reprocessar. |
| `BTAX-21` | Inventa passos de interface ("Crie uma conta", menu "Importação › XMLs e SPED", botão "Carregar"). |
| `BTAX-06` | Atribui a variação ao tipo de operação e não cita o anexo do Simples Nacional. |
| `BTAX-10` | Inventa painéis ("Total de Receita", "Total de Despesas") que não existem no Dashboard. |
| `BTAX-01` | Agora acerta o "valor bruto", mas inventa uma comparação com o mês anterior. |

**Limitação da avaliação.** Os 50 exemplos avaliados são os mesmos 50 usados no treino: o notebook treina com todo o `btax_dataset.parquet` e avalia `range(len(dataset))`. As métricas medem, portanto, quanto o modelo absorveu o próprio conjunto de treino, e não a capacidade de generalizar. Mesmo assim, ele erra fatos que estavam nas respostas esperadas do treino, como `BTAX-46`, o que reforça a conclusão da seção 4: o *fine-tuning* resolve tom e concisão, e os fatos precisam vir do RAG.

**Reprodutibilidade.** Com temperature 0, o Ollama só repete as respostas exatamente quando parte do modelo recém-carregado. Com o modelo aquecido por requisições anteriores, cerca de metade das 50 respostas mudou de uma execução para outra (23 de 50 numa medição), porque o estado do runner altera empates de token. O script descarrega o modelo antes de começar, e três execuções a partir do carregamento limpo produziram o mesmo arquivo, byte a byte.
