- created centralized pricing module using a single `PricingRule` model and `PricingRuleHistory` for history/version tracking.

- created `GLOBAL`, `STATE`, and `CITY` pricing scope support so one pricing system can handle country, state, and city wise overrides.

- created directory-based relations for country, state, and city so pricing always stays linked to master data.

- created generic admin pricing APIs for catalog, create, list, details, update, status change, delete, clone, template fetch, history, and restore.

- created service-wise pricing config handling for local, parcel, airport, outstation, and rental using flexible JSON pricing data.

- created pricing validation for scope rules, master existence, duplicate combinations, and service-specific pricing amounts.

- created update history flow so every pricing update stores a snapshot and increments version without using expire fields.

- created clone and restore flow so admin can copy parent pricing, edit it, and roll back from history when needed.

- created migration for centralized pricing rule tables and removed the old split global/state pricing approach from the schema.

