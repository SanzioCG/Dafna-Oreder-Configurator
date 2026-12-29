# ADR-053: The customer gets a document of their own

- Status: accepted (2026-12-29: the founder approved publishing it)
- Date: 2026-12-29
- Changes: D-12 / D-57 (what the customer's QR code and link open), builds on ADR-051

## Context

After sending an application the customer got only the assembly guide. The founder: the customer
must get the PDF too, and for them it should look nice, like the assembly guide, not like the
workshop's drawing.

## Decision

- `server/customerPdf.ts`, in the application's language (uz / ru), in the guide's style: page 1 the
  product in its own decor with its size in centimetres and its colours; page 2 the same product
  open (doors, drawers), what is in it and how many; last the QR code and button of the 3D page. A
  desk with nothing inside is one page. No price, no name or phone of the customer.
- The same signed link as the guide with `&doc=customer`; links printed before still open the guide.
- The "sent" screen: the button and the QR code open this document, the guide is a quiet link.
- A test (ADR-052) returns the same links, so staff see the customer's side as well.
- The order drawing carries the logo in its own colours again (in one colour the blue block ran
  into the D).

## Consequences

The order drawing for the office and the workshop and the masters' sheet keep their content.
