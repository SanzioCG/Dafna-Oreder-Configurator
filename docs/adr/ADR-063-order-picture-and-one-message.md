# ADR-063: The office's own order picture, and one message for one order

- Status: proposed (founder chose the samples 2027-01-02)
- Date: 2027-01-02

## Context

The sales chat got the customer's own 3D view, cropped to the furniture: every order looked
different, a narrow one had grey bars beside it, white furniture vanished on the light page and the
inside was not seen. A cart of three products made six messages with the customer's name three times
and no sum.

## Decision

- **Picture** (`src/viewer/orderPicture.ts`): always the same angle and a 1280 × 960 frame, closed and
  open next to each other (doors open, or drawers out), on a grey-beige background. A JPEG of about
  100 KB. It is drawn in the customer's browser with the same 3D scene: what a part does in it stands in its object's `userData.picture`. The cart, the comparison
  and the "sent" screen keep the customer's own view.
- **One order, one message** (`notifyOrder`): an album with the text under it, the customer once, the
  products under the numbers on their pictures, each with its application ID, then the sum. The
  drawings follow together. The number is written on the picture when the order is sent.
- A single product keeps its message. The workshop's messages do not change.
- The text is what has to arrive: when Telegram refuses the album, the text goes alone. A text over
  Telegram's 1024 characters for a caption goes first, as its own message, the album under it.

## Consequences

- The rows, IDs and statuses on `/manager` do not change; each product is still its own application.
- The products of an order are told together, so they are "sent" or "failed" together, and the nightly
  retry sends them together (without pictures: they are not stored).
- `renderPng` in the request may hold a JPEG; PNG is still taken from a page opened before the deploy.
- The test mode (ADR-052) shows the pictures and the one message.
- No sizes on the picture: the first version had them, the founder took them off (2027-01-02, "only in
  the information"). The message text and the drawing have them.
