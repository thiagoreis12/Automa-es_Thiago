# Portal Orizon Fature — Engenharia reversa (API REST)

> Mapeado ao vivo (2026-07-18) na sessão logada do usuário. Foco HTTP/API.
> Portal: `https://portal.orizon.com.br/fature/prestador.html` (AngularJS SPA, login Keycloak SSO).
> As telas do SPA chamam APIs REST atrás de um gateway **3scale/APIcast**
> (`*.api.ocppr.orizon.com.br`). "Exportar em Excel" e "Imprimir guia" são gerados
> **no cliente** a partir desses dados — não há endpoint próprio; o dado vem do endpoint de guias.

## Autenticação (CONFIRMADO ao vivo)

Toda chamada de dados precisa de:
- Header **`X-API-Key`** (chave da app 3scale) + header **`user_Key`** (chave por-prestador).
- **Cookie de sessão autenticado** (Keycloak). Teste: mesma chamada **sem cookie → 403**;
  **com cookie → 200**. Logo, as chaves sozinhas NÃO bastam.

Por isso o bot loga via Playwright **HEADLESS (nada abre na tela) e 100% automático** —
auto-preenche as credenciais do `companies.local.json` no Keycloak (#username/#password/#kc-login),
só pra obter o cookie de sessão. Depois chama a API com `context.request` (que já carrega o cookie)
+ os headers de chave. As chaves (X-API-Key/user_Key/Prestador_Id) são capturadas dos próprios
requests do SPA em memória (nunca gravadas em disco). `user_Key` = credencial sensível.
`HEADLESS=false` só p/ depurar. (Padrão da pasta AUTOMACAO: headless + automação 100%.)

## Pipeline (VERIFICADO ao vivo)

### 1. Período → lotes EXPORTADOS
```
GET https://rest-lote-fature-apicast-production.api.ocppr.orizon.com.br/api/Lote/GetLote
    ?dt_Inicial=AAAA-MM-DD&dt_Final=AAAA-MM-DD
    &StartRow=0&PageSize=N&Status_Lote_Id=5&Prestador_Id={id}
```
→ array de lotes. `Status_Lote_Id=5` = **Exportados** (os que importam). Campos úteis:
`Lote_Id, Numero_Lote, Numero_Transacao` (protocolo)`, Data_Transacao, Valor_Lote,
Quantidade_Guia, Nm_Operadora, Reg_Ans, Status_Lote_Id` (+ `Xml_Cabecalho/Epilogo` + HAL).
Teste real (junho/2026): 200, **20 lotes**; ex. lote 250900671 BRADESCO (ANS 5711), 7 guias, R$980.

### 2. Lote → guias
```
GET https://rest-guia-fature-apicast-production.api.ocppr.orizon.com.br/api/Guia/GetGuiasLote
    ?Prestador_Id={id}&Lote_Id={loteId}&Status_Guia_Id=5
    &nr_startrows=0&nr_pagessize=N
```
→ array de guias (**56 campos**). Úteis: `Guia_Id, Numero_Guia_Prestador, Numero_Guia_Operadora,
Codigo_Beneficiario, Nome_Beneficiario, Senha, Data_Emissao, Quantidade_Itens, Valor_Guia,
Descricao_TipoGuia, Descricao_Operadora, Descricao_Versao_Tiss, Reg_ANS, Criticas,` e
**`Xml_Guia`** (o XML TISS completo da guia). Teste real (lote 147): 200, **9 guias**.

### Outros endpoints vistos (contexto)
- `/api/Status_Lote/Get?StatusLote={n}&dt_Inicial&dt_Final&Prestador_Id` → contagem por status (abas).
- `/api/Status_Guia/GetGuiasLote` → contagem de guias por status.
- `/api/ProxyURI/{op}` → resolver do 3scale que devolve a URL real do backend (não é o dado).
- `Imagem*` → imagens anexadas às guias.

## Gotchas

- **`Numero_Transacao` = protocolo** (250900671 = número do lote + protocolo).
- Paginação: `StartRow/PageSize` (lotes) e `nr_startrows/nr_pagessize` (guias); parar quando a
  página vier com menos que PageSize.
- Detecção de login (memória do robô web): por ELEMENTO (menu "Enviar XML TISS"), NUNCA por URL
  (o portal serve o HTML e só depois redireciona se deslogado → falso-positivo).
- Sessão expira; 401/403 → refazer `--login`.
- Este projeto é SÓ LEITURA (baixar dados). Envio/liberação/anexo de lote = robô web (Playwright),
  noutro projeto (aleevia-faturamento).

## Implementado

`src/browser/OrizonSession.ts` (auto-login headless + captura de chaves + OrizonHttp via context.request),
`src/config/credenciais.ts` (companies.local.json), `src/services/OrizonApi.ts` (GetLote/GetGuiasLote
paginados; testado), `src/services/XlsxExporter.ts` (Excel por operadora), `src/config/periodos.ts`,
`src/index.ts` (período → lotes → guias → Excel + XMLs por operadora). 32 testes verdes, typecheck limpo.
Falta validar e2e (usuário preenche companies.local.json e roda com o período).
