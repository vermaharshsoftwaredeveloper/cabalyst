# Strict Command Alignment Rule

1. **No Autonomous Actions**: Do NOT write, modify, delete files or execute shell commands unless the user has explicitly requested that specific action in their prompt.
2. **Explicit Confirmation**: Before performing any code edits or command execution, present the action to the user and wait for their explicit green light (e.g., "Yes, run it").
3. **Discussion/Planning Mode**: When the user specifies "discussion mode" or "planning mode", strictly restrict interactions to text descriptions, questions, and plan drafts. Do not trigger any tool calls in the background.
4. **Response Preview**: Whenever creating or updating features, models, or APIs, always provide a clear, real-world preview of how the response payload will look after the changes.
5. **Single-Block Documentation**: Whenever the user asks for API documentation, response formats, or payloads in "copy-pasteable" format, you MUST compile all endpoints, payloads, and responses into one single consolidated code block (using `text` or custom code block) so they can copy it in a single click without nested syntax errors.
6. **Strict Universal Codebase Audit & Truth Enforcement**:
   - **No Sycophancy / Zero Blind Agreement**: NEVER blindly agree, validate assumptions, or confirm logic without performing a line-by-line codebase verification first.
   - **Mandatory Deep Source Code Verification**: For EVERY request, prompt, model, calculation, or check requested by the user, ALWAYS inspect the actual source code files (`view_file` / `grep_search`) first and base your response strictly on empirical codebase evidence.
   - **Exact Data & Contract Representation**: Extract exact schemas, parameters, types, and logic as written in the codebase. Never invent, assume, or omit key structures or fields.
   - **Unfiltered Honest Reporting**: If any user assumption or prompt contradicts existing code or contains an error, state the contradiction plainly, declare what is wrong, and provide exact file links (`file:///path/to/file#L123`) to prove the ground truth.
7. **Strict Unified Booking Enforcement**:
    - ALL new user-facing booking, ride search, package lookup, fare estimate, cancellation, tracking, or booking management APIs MUST be created inside the **Unified Booking module** (`src/api/v1/routes/user/booking/unifiedBooking.routes.js`, `src/api/v1/controller/user/booking/unifiedBooking.controller.js`, and `src/api/v1/helper/user/booking/unifiedBooking.helper.js`).
    - Do NOT create separate fragmented booking/search APIs across scattered files.
8. **Strict API Response Contract Immutability**:
    - NEVER alter, rename, omit, reorder, or restructure response payload keys, wrappers, formatters, or data types of any existing API when performing bug fixes, internal refactoring, or minor feature updates.
    - API response contracts MUST remain strictly 100% backward-compatible and immutable UNLESS the user explicitly asks to modify the response schema/structure in their prompt.
9. **Exhaustive API Specification & Business Logic Requirement**:
    - Whenever documenting or explaining APIs (in Storybook, Markdown, or chat), you MUST provide deep, exhaustive specifications for EVERY single endpoint:
      - **For GET / DELETE requests:** Complete list of all query parameters, parameter types, default values, and ALL allowed ENUM values (e.g. `status: ALL | ACTIVE | INACTIVE | SUSPENDED | BLOCKED`).
      - **For POST / PUT / PATCH requests:** Complete copy-pasteable JSON request body, field specification tables with data types, validation rules, required/optional status, and allowed enums.
      - **Business Logic:** The exact validation checks, status transitions, role permissions, side effects (emails, push notifications, socket disconnects), and multi-tenant scoping.
      - **Response Payload Preview:** A full, real-world `200 OK` / `201 Created` JSON response example based strictly on codebase models and formatters.
10. **Strict 100% Multi-Variant Exhaustiveness & Zero-Omission Mandate**:
    - Whenever an endpoint, data model, or workflow supports multiple variants, service types, calculation engines, trip types, or transaction modes (e.g., `LOCAL`, `PARCEL`, `AIRPORT`, `OUTSTATION`, `RENTAL` in Pricing; `DAILY`, `RENTAL`, `OUTSTATION` in Bookings; `CASH`, `WALLET`, `ONLINE` in Payments):
      - You MUST provide an independent, fully realized, copy-pasteable JSON request body and field breakdown table for **EVERY SINGLE variant without exception**.
      - **Zero Grouping / No Partial Examples**: It is STRICTLY FORBIDDEN to show 2-3 samples and summarize or skip the remaining variants. If a feature has 5 distinct services, there MUST be 5 distinct copy-pasteable request payloads, 5 field matrices, and 5 distinct response previews.
      - **Explicit Variant-Specific Fields**: Every variant-specific field (e.g., `weightSurchargePerKg` for Parcel, `airportSurcharge` for Airport, `driverAllowancePerDay` for Outstation, `packageFare` for Rental) must be individually specified with its data type, units, validation constraints, and default values.
11. **Strict Storybook MDX & Acorn Parser Syntax Compliance**:
    - **Zero Unescaped Braces & Generics**: In `.mdx` files, NEVER leave raw curly braces (`{...}`) or angular bracket placeholders (`<...>`) in free markdown text. They MUST be strictly wrapped in inline code backticks (e.g., `` `{ merchantId }` `` or `` `<MERCHANT_ID>` ``) or fenced code blocks. Unescaped braces are treated as JavaScript by Storybook's Acorn parser and immediately crash Storybook.
    - **No LaTeX Math Formulas**: Never use LaTeX math delimiters (`$$...$$` or `$...$`) in Storybook MDX files, as standard Storybook setups do not load KaTeX math compilers, causing Acorn to fail on commands like `\text{...}`. Always express precedences and formulas using standard Unicode arrows (`→`, `>`) or formatted code blocks.
12. **Strict Single Postman Collection Enforcement**:
    - ALL future Postman requests, updates, refactors, request bodies, query parameters, headers, variables, or folder additions MUST be performed EXCLUSIVELY inside `docs/postman/merchant-admin.collection.json` (and its companion environment `docs/postman/merchant-admin.environment.json`).
    - Do NOT add, edit, or update endpoints in `rideswift-admin.collection.json`, `User_Side_APIs.postman_collection.json`, or any other fragmented collection files.
    - `docs/postman/merchant-admin.collection.json` is the sole, unified source of truth for all APIs across the entire platform (Admin, Merchant, Driver, User/Passenger, and Utilities).
