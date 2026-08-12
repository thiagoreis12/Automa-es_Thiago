# lib/clinicaPortal.js

Resolve automaticamente o nome da pasta `downloads/{Clínica}/...`:

1. **Portal** — lê o prestador/clínica logado (quando o HTML expõe)
2. **`.env`** — `CLINICA=...` (fallback se o portal não mostrar nome)
3. **Padrão** — `Fibroendoscopia`

## Bots integrados (detecção automática após login)

- Assefaz, Real Grandeza, Unafisco
- BNDES-FAPES, Caberj, Camperj, Integral Saúde
- Petrobras-Pagamento, TOTVS-Faturamento, Unimed Fluminense
- Silvestre-Faturamento, Amil_Faturamentos

## Bots multi-empresa (`companies.local.json`)

Usam `company.name` do JSON (ex.: `GastroImagem`) — isso é intencional para consolidar várias clínicas.

Para forçar leitura do portal no futuro, use `CLINICA_FROM_PORTAL=true` (em implementação nos bots TS).

## Chaves de portal (`PORTAL_CLINICA_KEY`)

| Chave | Portais |
|-------|---------|
| `mvsaude` | Silvestre (MV Saúde / Portal TISS) |
| `sulamerica` | SulAmérica |
| `facil` | Fácil Informática (Assefaz, Real Grandeza, Unafisco) |
| `totvs` | TOTVS HAT |
| `conectasaude` | BNDES-FAPES |
| `auto` | tenta seletores genéricos |
