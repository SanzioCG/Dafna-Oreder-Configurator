# ADR-056: A demo of /b2b that touches nothing real

- Status: accepted (founder 2026-12-29: "Ha, saytga chiqar")
- Date: 2026-12-29

## Context

The founder wants to show B2B by using it ("B2B demo ishlatib ko'rsatamiz"). On the real page the
way ends before the offer: edging, assembly and CNC stand at 0 so'm and three parts (metal tube,
pedestal lock, cable grommet) have no price, and a furniture with an unpriced item gets no
customer's price (ADR-048). The real prices wait for the staff's answers and must not be filled
with made-up ones.

## Decision

- `/b2b?namoyish=1` ("Namoyish" in the page's head) is the same page with the same sign-in. The
  address alone decides it, so a reload stays in the demo and the real page is never turned into it.
- The page asks `/api/b2b?namoyish=1`. The server fills the gaps of the price list with made-up
  figures (`server/b2bDemo.ts`) for that one answer and marks the whole list as a trial. Nothing is
  written: a `PUT` in the demo is refused, and "Saqlash" of the cost items counts on that page only.
- Requests, pictures and pictures being drawn are kept in the browser under names of their own
  (`demo.ts`, `keptAs`), apart from the real ones.
- A dark strip on top says it is a demo. The offer says "Namuna. Narxlari haqiqiy emas" on the
  screen and on every page of the PDF, and the file's name starts with "Namuna".

## Consequences

- Prices that exist (1C, typed by hand) are the real ones in the demo too; what is missing is not.
- Pictures are drawn by the real studio and cost as much as any other.
- Once every price is known the demo still works; only the marks tell it from the real page.
