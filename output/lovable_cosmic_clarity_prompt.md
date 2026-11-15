# Lovable prompt — Cosmic Clarity landing page (corrected, 15 Nov)

Use this for **marketing only**. Keep the app itself in the Next.js repo
(`daana723/cosmic-astrology`, branch `cosmic-clarity-portal`) — rebuilding the app
in Lovable would fork it away from the ephemeris work and PR #1.

Paste everything below the line into Lovable.

---

Build a single-page landing site for a product called **Cosmic Clarity**, sold as a
£5.99 one-time full AstroPsychology birth-chart reading. It is part of a small
independent catalogue by author **Dana Pan** (pen name Indigo). No funding story,
no team section, no "built with AI" badges.

**Tone.** Quiet, literary, deep-indigo night palette with warm gold accents.
Serif display headings, generous whitespace, no gradients-on-everything, no
emoji. Write for a reader who is sensitive to hype.

**Sections, in this order.**

1. Hero: "Cosmic Clarity — a full AstroPsychology reading, £5.99." Sub-line: real
   planetary positions, whole-sign houses, the Midheaven, aspects and lunation
   phase, read in the AstroPsychology lineage of Jung and Rudhyar. One button:
   "Get the reading — £5.99" linking to `https://cosmic-astrology-portal-six.vercel.app/reading`.
2. "What you actually get" — an honest list, no invented claims: a table of the
   calculated chart (Sun, Moon, Mercury, Venus, Mars, Jupiter, Saturn, Ascendant,
   Midheaven, each by sign, degree and whole-sign house); the aspects with their
   orbs; the lunation phase; element and modality balance; a 1,400–1,800 word
   written interpretation; one integration practice.
3. "How it is made" — say plainly: the chart maths is computed in the browser from
   published astronomical methods; the interpretation is a hand-written rule-based
   library in the AstroPsychology tradition, **not** a chatbot answering you; the
   reading is reflection, not prediction.
4. "Also in the catalogue" — three cards: the book *AstroPsychology: The inner
   journey for personal transformation*; *The Tuning Fork Effect*; the free
   newsletter *Letters*. Each book card links **only** to its Amazon product page
   or the author page. **Do not add any "Read a sample" / "Look Inside" /
   read.amazon.com links anywhere** — the sample viewer shows the printed cover and
   we are replacing that artwork.
5. One question-and-answer block: "Is this an AI reading?" — answer: the £5.99 reading
   makes no model calls at all; a separate AI astrologer exists in the app and is
   optional.
6. Footer: contact `contact@indigos.uk`, Amazon author page
   `https://www.amazon.com/stores/Dana-Pan/author/B0DVPSVPFF`.

**Do not build.** No sign-up form that stores data, no payment processing (the £5.99
checkout is a Stripe link we supply separately), no dashboard, no auth, no
AI chat widget, and no API keys anywhere in the client. If asked to make the page
"smarter", say: this page is deliberately static — the product does the work.
