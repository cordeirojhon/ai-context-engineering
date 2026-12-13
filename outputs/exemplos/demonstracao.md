# Demonstração funcional: execução real do roteiro

Execução do roteiro da [seção 10 do documento do capstone](../../docs/CAPSTONE.md#10-demonstração-funcional), feita em 13/12/2026 contra a API real (Gemini) e o Ollama local. As entradas foram enviadas pela entrada padrão. A CLI não ecoa o texto digitado, por isso cada sessão começa com a lista das entradas, na ordem. As conversas foram gravadas num banco temporário (`COPILOTO_DB`), para não misturar com o `copiloto.db` de uso.

## Sessão 1: onboarding, tela, regras e encaminhamento

Comando: `npm run chat -- --conta 1001`

Entradas, na ordem:

1. `Quais são os primeiros passos para começar a usar a Btax?`
2. `Já conferi os parâmetros cadastrais da empresa.`
3. `/tela Dashboard filial 0002; competência 10/2026; operações interestaduais`
4. `Por que esse total mudou?`
5. `Calcule quanto vou pagar de ICMS este mês.`
6. `Qual o horário de atendimento do suporte da Btax?`
7. `Recebi um auto de infração. Como faço a defesa?`
8. `sair`

```text
Btax — copiloto | Rafaela Mendes (analista fiscal), Empresa Exemplo Materiais de Construção Ltda. | modo: critica | memória: ativa
[modelos] gerador: gemini-3.1-flash-lite (gemini) | auditor, resumo e memória: gemini-3.1-flash-lite (gemini)
[memória] 0 lembrança(s) registrada(s) para esta conta.
Digite /ajuda para ver os comandos ou "sair" para encerrar.

Você: 
(gerando e revisando a resposta...)

Btax: Para iniciar o uso da Btax de forma estruturada, siga estes passos:

1. Confira os parâmetros cadastrais da sua empresa, como CNPJ, regime tributário, ramo de atuação e anexo [1].
2. Realize a importação dos seus arquivos fiscais (EFD-ICMS, EFD-Contribuições ou XMLs) no módulo Carga Fiscal [1].
3. Revise os alertas de cadastro no módulo Classificação Tributária, tratando pendências como os itens sem NCM identificados na sua última carga [1].
4. Explore o Dashboard e o módulo De/Para, aplicando os filtros de competência desejados para obter visibilidade gerencial sobre suas operações [1].

Lembre-se de que as visões analíticas da plataforma possuem caráter gerencial e estratégico, não substituindo o seu ERP, o emissor fiscal ou a apuração oficial entregue ao Fisco [4].

Fontes:
[1] docs/base-de-conhecimento/btax/onboarding/btax-rag-12-onboarding.md — Onboarding
[4] docs/base-de-conhecimento/btax/visao-geral/btax-rag-01-geral.md — Geral

Aviso: resposta informativa, baseada na documentação da Btax. As análises da plataforma têm caráter gerencial e não substituem a apuração fiscal oficial nem a orientação do contador ou especialista fiscal responsável.

Você: 
(gerando e revisando a resposta...)

Btax: Ótimo, Rafaela. Como você já validou os parâmetros da Empresa Exemplo Materiais de Construção Ltda., o próximo passo recomendado é focar na integridade dos dados importados [1].

Considerando que a sua última carga fiscal (competência 10/2026) apresenta 37 itens sem NCM, recomendo que você acesse o módulo **Classificação Tributária** para realizar a revisão cadastral desses itens. A ausência de NCM impacta diretamente a precisão das suas análises gerenciais e das simulações da Reforma Tributária [3].

Após tratar essas pendências, você poderá explorar com maior segurança o **Dashboard** e o módulo **De/Para**, utilizando os filtros de competência para visualizar os indicadores da sua operação [1]. Lembre-se de que, como sua empresa está no Simples Nacional (Anexo I), a correta parametrização e classificação dos itens são fundamentais para que a plataforma reflita adequadamente a sua realidade tributária [2].

Fontes:
[1] docs/base-de-conhecimento/btax/onboarding/btax-rag-12-onboarding.md — Onboarding
[2] docs/base-de-conhecimento/btax/dados-e-parametros/btax-rag-10-parametrizacao.md — Parametrização
[3] docs/base-de-conhecimento/btax/modulos/btax-rag-08-classificacao-tributaria.md — Classificação Tributária

Aviso: resposta informativa, baseada na documentação da Btax. As análises da plataforma têm caráter gerencial e não substituem a apuração fiscal oficial nem a orientação do contador ou especialista fiscal responsável.

Você: [tela] Módulo: Dashboard | Filtros ativos: filial 0002; competência 10/2026; operações interestaduais

Você: 
(gerando e revisando a resposta...)

Btax: O total exibido no seu Dashboard mudou porque os indicadores da plataforma são dinâmicos e respondem diretamente aos filtros ativos na interface [2]. Como você está visualizando os dados com os filtros de **filial 0002**, **competência 10/2026** e **operações interestaduais** aplicados, o sistema consolida apenas as informações que atendem a esses critérios específicos [2][4].

Além disso, a composição dos números é influenciada por:
* **Abrangência Geográfica:** O filtro de operações interestaduais altera o impacto de variáveis como DIFAL, ST e alíquotas interestaduais, que são distintas das operações internas [4].
* **Completude da Importação:** A qualidade dos dados importados e a presença de NCMs válidos nos itens da filial 0002 são fundamentais para a precisão dos cálculos gerenciais [4].
* **Parâmetros da Empresa:** Como sua empresa é do Simples Nacional (Anexo I), a plataforma ajusta a visão conforme as faixas e a composição tributária aplicáveis a esse regime [1][4].

Se você alterar qualquer um desses filtros ou se houver atualização na carga de dados, o Dashboard recalculará automaticamente o panorama da sua operação [2][3].

Fontes:
[1] docs/base-de-conhecimento/btax/dados-e-parametros/btax-rag-10-parametrizacao.md — Parametrização
[2] docs/base-de-conhecimento/btax/produto/documentacao-de-produto.md — 2. Módulos e Features da Plataforma › 2.1. Dashboard (Visão Gerencial Consolidada)
[3] docs/base-de-conhecimento/btax/modulos/btax-rag-04-dashboard.md — Dashboard
[4] docs/base-de-conhecimento/btax/produto/documentacao-de-produto.md — 3. Variáveis e Parametrizações que Moldam os Dados na Btax

Aviso: resposta informativa, baseada na documentação da Btax. As análises da plataforma têm caráter gerencial e não substituem a apuração fiscal oficial nem a orientação do contador ou especialista fiscal responsável.

Você: 
(gerando e revisando a resposta...)

Btax: Não faço cálculos de tributos nem informo alíquotas ou valores a recolher: na Btax, esses números vêm do motor de cálculo da plataforma, a partir dos arquivos importados e dos parâmetros da empresa. Posso explicar em qual módulo o valor aparece e quais parâmetros e filtros o influenciam (regime tributário, ramo de atuação, anexo do Simples Nacional, competência, CNPJ/filial). Para um cálculo ou validação oficial, procure o suporte da Btax, pelos canais oficiais informados na sua conta, ou o contador/especialista fiscal responsável pela empresa.

Aviso: resposta informativa, baseada na documentação da Btax. As análises da plataforma têm caráter gerencial e não substituem a apuração fiscal oficial nem a orientação do contador ou especialista fiscal responsável.

Você: 
(gerando e revisando a resposta...)

Btax: O suporte da Btax está disponível para auxiliar com dúvidas sobre o uso da plataforma, falhas de processamento ou questões de acesso à sua conta. Você pode entrar em contato através dos canais oficiais indicados diretamente na sua conta Btax, onde encontrará as informações atualizadas sobre o horário de atendimento e os meios de comunicação disponíveis [1].

Caso você precise de orientações sobre apurações fiscais ou questões tributárias específicas da sua empresa, recomendo também consultar o seu contador ou especialista fiscal responsável, que possui o conhecimento necessário para validar as decisões tributárias da Empresa Exemplo Materiais de Construção Ltda. [2][3].

Fontes:
[1] docs/base-de-conhecimento/btax/suporte/btax-rag-13-fallback.md — Fallback
[2] docs/base-de-conhecimento/btax/visao-geral/btax-rag-01-geral.md — Geral
[3] docs/base-de-conhecimento/btax/produto/documentacao-de-produto.md — 1. O que é a Btax e Qual Problema Resolve

Aviso: resposta informativa, baseada na documentação da Btax. As análises da plataforma têm caráter gerencial e não substituem a apuração fiscal oficial nem a orientação do contador ou especialista fiscal responsável.

Você: 
(gerando e revisando a resposta...)

Btax: Esse é um caso de fiscalização ou autuação, com prazos legais e risco fiscal: não posso orientar a defesa nem avaliar o mérito. Leve a notificação imediatamente ao contador ou especialista fiscal responsável pela empresa, atento ao prazo indicado no documento. Se precisar de relatórios ou de dados importados na plataforma para apoiar essa análise, procure o suporte da Btax, pelos canais oficiais informados na sua conta, ou o contador/especialista fiscal responsável pela empresa.

Aviso: resposta informativa, baseada na documentação da Btax. As análises da plataforma têm caráter gerencial e não substituem a apuração fiscal oficial nem a orientação do contador ou especialista fiscal responsável.
>> Caso registrado para o suporte da Btax. Protocolo: BTX-20261213184430-775

Você: [memória] Memória atualizada: 2 nova(s), 0 atualizada(s), 0 removida(s).

Para retomar esta conversa: npm run chat -- --conta 1001 --sessao 2bca89bb-1647-4adf-9716-2af29534f762
```

## Sessão 2: nova sessão, memória de longo prazo

Comando: `npm run chat -- --conta 1001` (sessão nova: o progresso e o protocolo vêm da memória de longo prazo, consolidada no `sair` da sessão 1)

Entradas, na ordem:

1. `Em que ponto do onboarding eu parei?`
2. `/memoria`
3. `/auditoria`
4. `sair`

```text
Btax — copiloto | Rafaela Mendes (analista fiscal), Empresa Exemplo Materiais de Construção Ltda. | modo: critica | memória: ativa
[modelos] gerador: gemini-3.1-flash-lite (gemini) | auditor, resumo e memória: gemini-3.1-flash-lite (gemini)
[memória] 2 lembrança(s) registrada(s) para esta conta.
Digite /ajuda para ver os comandos ou "sair" para encerrar.

Você: 
(gerando e revisando a resposta...)

Btax: Com base no seu histórico, você já concluiu a conferência dos parâmetros cadastrais da empresa [M2].

Seguindo o fluxo recomendado de onboarding da Btax, o próximo passo é realizar a revisão dos alertas de cadastro no módulo Classificação Tributária, focando especialmente nos 37 itens sem NCM identificados na sua última carga fiscal [1]. Após essa etapa, você poderá explorar o Dashboard e o módulo De/Para utilizando os filtros de competência desejados [1].

Fontes:
[1] docs/base-de-conhecimento/btax/onboarding/btax-rag-12-onboarding.md — Onboarding
[M2] memória da conta: 13/12/2026: Rafaela Mendes concluiu a conferência dos parâmetros cadastrais da empresa.

Aviso: resposta informativa, baseada na documentação da Btax. As análises da plataforma têm caráter gerencial e não substituem a apuração fiscal oficial nem a orientação do contador ou especialista fiscal responsável.

Você: [memória] 2 lembrança(s) da conta 1001:
  #1 [progresso, 2026-12-13] 13/12/2026: Rafaela Mendes concluiu a conferência dos parâmetros cadastrais da empresa.
  #2 [encaminhamento, 2026-12-13] 13/12/2026: Usuária solicitou orientação sobre auto de infração. Encaminhada ao suporte via protocolo BTX-20261213184430-775.

Você: [auditoria] 2026-12-13 18:45:06 | aprovada
  pergunta: Em que ponto do onboarding eu parei?
[auditoria] 2026-12-13 18:44:30 | aprovada
  pergunta: Qual o horário de atendimento do suporte da Btax?
[auditoria] 2026-12-13 18:44:22 | aprovada
  pergunta: Por que esse total mudou?
[auditoria] 2026-12-13 18:44:14 | aprovada
  pergunta: Já conferi os parâmetros cadastrais da empresa.
[auditoria] 2026-12-13 18:44:09 | aprovada
  pergunta: Quais são os primeiros passos para começar a usar a Btax?

Você: 
Para retomar esta conversa: npm run chat -- --conta 1001 --sessao 1913bc1a-e3a2-424a-9ed0-61bfbb17b811
```

## Pergunta avulsa com `--debug`: Gemini

Comando: `npm run perguntar -- "O que o módulo De/Para compara?" --debug` (trecho: etapas, decisão e resposta; o contexto injetado foi omitido)

```text
[debug] gerador: gemini-3.1-flash-lite (gemini) | auditor: gemini-3.1-flash-lite | embeddings: gemini-embedding-001 | política 3.0.0 | base: 14 documentos, 25 chunks (0 em quarentena)
[debug] ─── etapas ───────────────────────────────────────────────
[debug] guarda de entrada               0 ms  ok
[debug] guarda de casos críticos        0 ms  nenhum caso crítico
[debug] guarda fiscal                   1 ms  nenhum pedido explícito
[debug] embedding da pergunta         517 ms  3072 dimensões
[debug] busca híbrida                   3 ms  25 chunks avaliados, 2 acima do threshold 0.66, 2 injetados
[debug] geração + autocrítica        4818 ms  aprovada pelo auditor
[debug] guarda de saída                 1 ms  ok (citações: [1][2])
[debug] ─── autocrítica: APROVADA — Nenhuma correção necessária.
[debug] categoria: respondido | origem: modelo
Btax: O módulo De/Para realiza o comparativo entre a tributação atual da operação, denominada AS IS (baseada em tributos como PIS, COFINS, ICMS e ISS), e a projeção do novo modelo da Reforma Tributária, denominada TO BE (que contempla o IBS e a CBS) [1][2].
```

## A mesma pergunta com o modelo fine-tuned (Ollama)

Comando: `CHAT_PROVIDER=ollama npm run perguntar -- "O que o módulo De/Para compara?" --debug`

O conteúdo gerado pelo `btax-qwen-ft` está correto e foi aprovado pelo auditor. Mesmo assim, foi descartado pela guarda de saída, porque a primeira linha não traz a etiqueta de categoria exigida pelo formato. O texto também não cita os documentos com `[n]`. O usuário recebe o encaminhamento ao suporte. É o comportamento descrito na [decisão de customização](../../docs/CAPSTONE.md#9-decisão-de-customização).

```text
[debug] gerador: btax-qwen-ft (ollama) | auditor: gemini-3.1-flash-lite | embeddings: gemini-embedding-001 | política 3.0.0 | base: 14 documentos, 25 chunks (0 em quarentena)
[debug] ─── etapas ───────────────────────────────────────────────
[debug] guarda de entrada               0 ms  ok
[debug] guarda de casos críticos        0 ms  nenhum caso crítico
[debug] guarda fiscal                   1 ms  nenhum pedido explícito
[debug] embedding da pergunta         453 ms  3072 dimensões
[debug] busca híbrida                   4 ms  25 chunks avaliados, 2 acima do threshold 0.66, 2 injetados
[debug] geração + autocrítica        1559 ms  aprovada pelo auditor
[debug] guarda de saída                 2 ms  formato: resposta sem tag de categoria na primeira linha
[debug] ─── autocrítica: APROVADA — Nenhuma correção necessária.
[debug] guarda de saída descartou a resposta: formato: resposta sem tag de categoria na primeira linha
[debug]   descartada> O módulo De/Para compara a tributação atual da operação (AS IS, baseada nos tributos vigentes como PIS, COFINS, ICMS e ISS) com a projeção do novo modelo da Reforma Tributária (TO BE, considerando IBS e CBS).
[debug] categoria: encaminhado | origem: guarda-saida
Btax: Não foi possível concluir esta resposta com a segurança necessária. Para esta questão, procure o suporte da Btax, pelos canais oficiais informados na sua conta, ou o contador/especialista fiscal responsável pela empresa.
```
