# Third-party notices

This project is derived from [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo),
distributed under the MIT license in [LICENSE](LICENSE).

The bundled model capability and reference pricing catalog is derived from
[models.dev](https://models.dev/), maintained in
[anomalyco/models.dev](https://github.com/anomalyco/models.dev), under the MIT license.
Its license is reproduced in [third_party/models.dev.LICENSE](third_party/models.dev.LICENSE).
The catalog snapshot date is stored in `src/services/connections/catalog.generated.ts`.

Catalog data is a reference, and may differ from a provider's actual rates,
regional or negotiated prices, gateway rates, tool charges, and multimodal billing.
The catalog is shipped as a local file; the application does not contact models.dev at runtime.
Only the maintainer's `pnpm models:update` command downloads a new snapshot.

Selected official CNY rates are manually checked against provider pricing pages.
Sources and verification dates are preserved in `scripts/official-prices.mjs` and the generated catalog.
DeepSeek's bundled 2026 public-holiday dates were checked using
[Timor's public holiday data](https://timor.tech/api/holiday/year/2026).

USD/CNY reference rates are retrieved from [Frankfurter](https://frankfurter.dev/),
using [European Central Bank reference exchange rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html).
The bundled offline observation is dated 2026-11-27 and was checked on 2026-11-29.
Rates are references for local estimates, not settlement or trading quotes.

Other dependencies remain subject to their respective licenses.
