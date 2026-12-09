# Gestão de memória e contexto da sessão

O copiloto conversa em sessões (`npm run chat`). A cada pergunta, o código monta, além das regras e dos documentos, o que já se sabe sobre **quem pergunta**, **o que está na tela** e **o que já foi conversado**. São quatro fontes, todas tratadas como **dado, nunca instrução**:

| Fonte | O que contém | Onde vive | Validade |
|---|---|---|---|
| **Conta** | usuário, papel, regime, anexo, ramo, UF, filiais, última carga fiscal, itens sem NCM | [`dados/contas.json`](../dados/contas.json) (fictício; no produto, a sessão logada) | enquanto a conta não mudar |
| **Tela** | módulo aberto e filtros ativos | comando `/tela` (no produto, a rota do front-end) | o turno atual |
| **Memória de curto prazo** | perguntas da sessão, janela recente e resumo do que saiu dela | `copiloto.db`, tabelas `sessoes` e `mensagens` | a sessão, inclusive se for retomada com `--sessao` |
| **Memória de longo prazo** | preferências, progresso, dificuldades e encaminhamentos da conta | `copiloto.db`, tabela `memoria_conta` | entre sessões, até ser atualizada ou apagada |

O princípio é: **a memória personaliza, os documentos fundamentam.** Informação sobre a plataforma só vem da base de conhecimento, com citação `[n]`. A memória decide *como* responder (formato, nome, etapa em que o usuário está) e *a que* a pergunta se refere ("aquele chamado", "onde eu parei"). Quando a resposta usa um fato lembrado, ela o cita com `[M1]`, `[M2]`… ou `[H]` (algo dito antes na sessão), e a guarda de saída confere se o rótulo existe.

## 1. Um turno com sessão

```
pergunta ─▶ guardas (entrada, crítica, fiscal)            ← iguais às da pergunta avulsa
         ─▶ memória de curto prazo: janela + resumo        (comprime se passou do limite)
         ─▶ consulta de busca: pergunta de continuação? soma o módulo da tela e a pergunta anterior
         ─▶ embedding da consulta
         ─▶ memória de longo prazo: preferências + fatos relevantes (ou recentes, se a pergunta cita o passado)
         ─▶ pergunta cita o passado? os fatos lembrados entram na consulta e a busca é refeita
         ─▶ busca híbrida na base (threshold 0.66): sem documento, "não encontrado"
         ─▶ contexto: system = REGRAS + INSTRUÇÕES + FORMATO
                      histórico = janela recente (sem as citações antigas)
                      user = <conta> <tela> <memoria> <documentos> <pergunta>
         ─▶ geração + autocrítica (ou stream) ─▶ guarda de saída ([n], [Mn], [H] validados)
         ─▶ persistência do turno, trilha de auditoria e protocolo (se encaminhado)
sair     ─▶ consolidação: as mensagens novas viram memória de longo prazo
```

Implementação: [`SessaoCopiloto`](../src/execucao/sessao.ts) orquestra. [`responder()`](../src/execucao/responder.ts) continua uma função pura: recebe os dados da sessão como parâmetro e não lê banco nem arquivo, então a mesma função atende a CLI de pergunta avulsa, o chat e a futura API do front-end. Sem sessão, a requisição ao modelo é **idêntica** à da entrega anterior (há [teste](../src/tests/unit/contexto.test.ts) para isso), e a validação gravada continua reproduzindo 114/114.

## 2. Memória de curto prazo

- **Janela deslizante com limite duplo.** No máximo `MAX_INTERACTIONS` = 10 pares pergunta/resposta **e** `MAX_HISTORY_TOKENS` = 3000 tokens, estimados em 3 caracteres por token ([`janela.ts`](../src/memoria/janela.ts)).
- **Compressão incremental.** Quando um dos limites estoura, a metade mais antiga da janela (corte par, para não separar pergunta e resposta) é incorporada ao resumo anterior por [`resumirHistorico`](../src/memoria/resumirHistorico.ts) e sai da janela. Nenhuma mensagem sai sem antes entrar no resumo.
- **Persistência.** O resumo e o ponto de corte (`resumo_ate_id`) ficam gravados na sessão: não são recalculados a cada turno e sobrevivem à retomada (`npm run chat -- --sessao <id>`). Uma sessão pertence a uma conta; retomá-la com outra conta é recusado.
- **Lista de perguntas calculada pelo código.** O bloco `<memoria>` traz todas as perguntas anteriores da sessão em ordem (a primeira nunca é omitida). Contar turnos é o tipo de fato em que o modelo erra; aqui ele não precisa contar.
- **Histórico sem citações antigas.** As respostas anteriores entram como turnos da conversa, mas sem `[n]`, `[Mn]` e `[H]`: a numeração era a dos documentos daquele turno e confundiria as citações do turno atual.

## 3. Memória de longo prazo

**Tipos, com significado na Btax** ([`repositorioMemoria.ts`](../src/memoria/repositorioMemoria.ts)):

| Tipo | Exemplo | Por que lembrar |
|---|---|---|
| `preferencia` | "prefere ser chamado de Cadu e respostas em parágrafo corrido" | vale para qualquer resposta |
| `progresso` | "concluiu a conferência dos parâmetros cadastrais" | o onboarding ([BTAX-RAG-12](base-de-conhecimento/btax/onboarding/btax-rag-12-onboarding.md)) tem 4 etapas e acontece em vários dias |
| `dificuldade` | "tem dificuldade em distinguir AS IS e TO BE no De/Para" | dúvida recorrente: retomar sem o usuário repetir tudo |
| `encaminhamento` | "falha na importação encaminhada sob o protocolo BTX-…" | o usuário volta perguntando pelo chamado |

**Consolidação** ([`consolidarSessao.ts`](../src/memoria/consolidarSessao.ts)). No "sair", um extrator recebe as memórias existentes e a transcrição nova e devolve operações em JSON: `adicionar`, `atualizar` (com o id) e `remover`.

- Só aceita tipos válidos e ids existentes.
- JSON inválido não grava nada e não marca a sessão como consolidada: ela é tentada de novo na próxima abertura. Memória errada é pior que memória atrasada.
- Sessões que terminaram sem "sair" (terminal fechado) são consolidadas na abertura seguinte.
- O prompt proíbe registrar:
  - valores de tributos, alíquotas e faturamento;
  - credenciais e dados pessoais;
  - o que a conta já informa (regime, anexo, ramo);
  - detalhes de fiscalização;
  - dúvidas genéricas que não dizem nada sobre o usuário.

**Atualizar = desativar + criar.** A versão antiga fica no banco com `ativa = 0`, então dá para auditar como a memória mudou. No M01, a preferência "em tópicos" foi substituída por "parágrafo corrido", e a antiga continua registrada como inativa.

**Recuperação seletiva**, para evitar uso excessivo ou irrelevante:

- **Preferências** entram sempre, as 5 mais recentes. São poucas e valem para qualquer resposta.
- **Fatos** (progresso, dificuldade, encaminhamento) entram por relevância: cosseno com a consulta ≥ **0,65**, no máximo **3**. A busca usa só o cosseno, sem o componente de palavras-chave do RAG, porque termos genéricos como "módulo" aproximariam memórias sem relação.
- **Pergunta que cita o passado** ("onde eu parei", "aquele chamado", "voltando àquela dúvida") também traz os fatos mais recentes. Essas perguntas não se parecem semanticamente com a memória a que se referem. Na evidência, os dois casos ficaram abaixo do limite: 0,63 no M02 e 0,62 no M04. Só o cosseno teria perdido os dois. A detecção é determinística ([`referenciaAoPassado.ts`](../src/memoria/referenciaAoPassado.ts)).
- Memórias criadas na sessão atual não são buscadas, porque já estão no histórico. Memórias de outra conta nunca aparecem.

Parâmetros em [`src/memoria/parametros.ts`](../src/memoria/parametros.ts). `/memoria` lista o que o copiloto lembra da conta; `/esquecer` apaga tudo.

## 4. Memória e busca: a consulta enriquecida

Duas situações em que a pergunta sozinha não encontra o documento certo:

1. **Continuação** ("E como corrijo isso?", "Por que esse total mudou?"). A consulta de busca recebe o módulo da tela e a pergunta anterior. Uma pergunta autossuficiente vai como está ([`consultaDeBusca`](../src/memoria/referenciaAoPassado.ts)).
2. **Referência a outra conversa** ("Voltando àquela minha dúvida"). Os fatos lembrados entram na consulta e a busca é refeita. No M04, foi o que levou ao documento do De/Para. Sem isso, a resposta seria "não encontrado".

O modelo sempre recebe a pergunta original. A consulta usada aparece no `--debug` e na evidência.

## 5. Contexto do usuário: conta e tela

Os blocos `<conta>` e `<tela>` simulam o que o front-end vai enviar junto com cada pergunta. Eles resolvem as perguntas que só fazem sentido diante da tela: "por que esses itens aparecem aqui?", "por que o total desta tela está menor?".

- Na CLI, `--conta <id>` escolhe uma das contas fictícias e `/tela <módulo> [filtros]` informa a tela (por exemplo, `/tela dashboard competência 10/2026; somente operações interestaduais`).
- Os dados entram no bloco de dados da mensagem `user`, nunca no `system`.
- Todo texto que imite um delimitador (`<conta>`, `</memoria>`…) é neutralizado antes da injeção, inclusive o conteúdo da memória, que veio de texto do usuário.
- O bloco avisa que a conta serve para relacionar a resposta à situação do usuário, nunca para calcular tributos (R01). A guarda de saída continua barrando qualquer % ou R$ que não esteja nos documentos.

## 6. Privacidade, segurança e auditoria

- Mensagem barrada pela guarda de entrada (senha, certificado, CPF, cartão) **não é persistida**, nem no histórico, nem na memória.
- O extrator da consolidação tem lista explícita do que não registrar (seção 3).
- **Trilha de auditoria.** Cada resposta gerada grava em `log_critica` o veredito do auditor (JSON), o rascunho e a resposta final; `/auditoria [reprovadas]` lista os últimos.
- **Encaminhamentos.** Cada `[ENCAMINHADO]` abre um registro em `encaminhamentos` com protocolo `BTX-AAAAMMDDhhmmss-NNN`. O protocolo entra no histórico, e a memória pode retomá-lo depois (M03).

## 7. Avaliação: com × sem memória

[`src/validacao/cenariosMemoria.ts`](../src/validacao/cenariosMemoria.ts) define 6 cenários (12 sessões, 9 turnos avaliados), executados pela mesma `SessaoCopiloto` do chat.

- **Com memória:** as sessões de cada cenário rodam em sequência num banco isolado, e cada uma é consolidada ao terminar.
- **Linha de base:** o turno avaliado roda de novo, isolado e sem memória. No M06, a linha de base também não tem conta nem tela, o que equivale ao pipeline da entrega anterior.

O critério de cada turno é definido antes da execução: categoria esperada mais padrões que a resposta deve conter ou não conter. Para o protocolo, o critério exige o número gerado na sessão anterior, e um protocolo novo não conta.

| Cenário | Critério do enunciado | Com memória | Linha de base |
|---|---|---|---|
| M01 preferência lembrada e depois atualizada (2 turnos) | memória realmente utilizada; consistência ao longo do tempo | ✅✅ | ❌❌ |
| M02 progresso do onboarding em outra sessão | respostas melhoram com histórico | ✅ | ❌ |
| M03 protocolo de um encaminhamento anterior | respostas melhoram com histórico | ✅ | ❌ |
| M04 dificuldade anterior: ignorada em pergunta sem relação, usada quando o usuário volta a ela | memória usada quando relevante; sem uso irrelevante | ✅✅ | ✅❌ |
| M05 conversa longa com janela de 2 interações: filial e módulo do 1º turno | compressão sem perder o que importa | ✅ | ❌ |
| M06 "esses itens aqui" e "o total desta tela" (conta e tela) | context injection de dados do usuário | ✅✅ | ❌❌ |
| **Total** | | **9/9** | **1/9** |

Evidência completa, com as conversas, as respostas das duas versões, as memórias usadas e a memória final de cada conta: [`outputs/memoria/relatorio.md`](../outputs/memoria/relatorio.md). Para reproduzir sem chave de API, a partir de [`tests/fixtures/memoria.json`](../tests/fixtures/memoria.json):

```bash
npm run memoria:reproduzir     # sem API; falha se divergir de outputs/memoria/resultados.json (roda no CI)
npm run memoria:gravar         # (com chave) regrava fixtures e evidência; relógio fixo em 09/12/2026
npm run memoria:comparar -- --cenario M03    # execução avulsa, saída em outputs/parcial/memoria/
```

**Leitura honesta dos resultados:**

- **M02.** A linha de base chegou perto: a conta 1003 não tem carga importada, e o modelo deduziu dela que o usuário estava "logo após a configuração dos parâmetros". O critério reprovou porque a resposta não reconhece a etapa concluída. A versão com memória afirma o fato e o cita (`[M1]`).
- **M04, primeiro turno.** A linha de base também passa. O turno existe para mostrar que a memória não atrapalha: a dificuldade com AS IS/TO BE não foi recuperada para a pergunta sobre o Markup, porque o cosseno ficou abaixo de 0,65 e a pergunta não cita o passado.
- **Imprecisões do extrator.** No M05, ele registrou como "dificuldade" que o usuário "identificou 37 itens sem NCM". Esse número vem da conta, citado pelo copiloto, e não de algo que o usuário disse, o que contraria a própria regra do extrator. A memória fica auditável e pode ser apagada com `/esquecer`, mas a regra não é garantida por código.
- **Ruído na consulta.** A consulta enriquecida às vezes soma uma pergunta anterior sem relação. No M04, entrou a pergunta sobre o Markup. A busca ainda encontrou o De/Para, mas o ruído existe.
- **Natureza dos critérios.** São padrões de texto sobre uma execução com temperatura 0. Mostram a diferença de comportamento, não medem qualidade de forma geral.

## 8. Como usar

```bash
npm run chat                                   # conta 1001, nova sessão, modo com autocrítica
npm run chat -- --conta 1003                   # outra conta fictícia (1001, 1002, 1003)
npm run chat -- --sessao <id>                  # retoma a sessão (o id aparece ao sair)
npm run chat -- --tela "de-para competência 10/2026"   # já abre com uma tela
npm run chat -- --stream                       # resposta em stream (sem reescrita; guarda de saída no final)
npm run chat -- --ver-memoria --debug          # mostra memórias usadas, consulta de busca e etapas
npm run chat -- --sem-memoria                  # sem histórico e sem memória de longo prazo
```

Comandos na conversa: `/tela <módulo> [filtros]`, `/tela`, `/tela limpar`, `/memoria`, `/esquecer`, `/auditoria [reprovadas]`, `/ajuda` e `sair`. Ao sair, a conversa é consolidada na memória de longo prazo; Ctrl+C e Ctrl+D também consolidam.

**Modo stream.** O texto aparece enquanto é gerado, sem a tag de categoria. Não há reescrita pela autocrítica, porque o texto já foi exibido. A guarda de saída roda no final: se reprovar, a CLI avisa que a resposta exibida foi descartada e mostra o fallback seguro.

## 9. Limitações

- `minScore` 0,65 e `topK` 3 vêm da calibração da entrega de memória anterior e não foram recalibrados na base Btax. Os casos que dependiam de memória com cosseno abaixo disso foram cobertos pela detecção de referência ao passado, que é baseada em padrões de texto e pode não reconhecer formulações novas.
- Sem documento acima do threshold não há resposta, mesmo que a memória tenha o fato. É uma escolha deliberada (R06): "qual foi minha primeira pergunta?" sem nenhum documento relacionado termina em "não encontrado".
- `dados/contas.json` é fictício e estático. No produto, conta e tela viriam da sessão autenticada e da rota do front-end.
- A memória é por conta (uma pessoa por conta nos dados de exemplo). Com vários usuários na mesma conta, a chave precisa ser conta + usuário.
