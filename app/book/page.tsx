import type { Metadata } from "next";
import BookClient from "./BookClient";

export const metadata: Metadata = {
  title: "Are You For Real? — Free Pre-Construction Book by Sam Sharma | Findle",
  description:
    "Before you sign, read this. Are You For Real? The Global Pre-Construction Investment Playbook by Sam Sharma, Founder of Findle.global & Sam Sharma Realty — free magazine ebook. Read all 13 chapters, save your journey, and decide: Buy, Wait, or Walk Away.",
  alternates: { canonical: "https://www.findle.global/book" },
  openGraph: {
    title: "Are You For Real? — The Global Pre-Construction Investment Playbook",
    description:
      "Free magazine ebook by Sam Sharma, Founder of Findle.global & Sam Sharma Realty. Read, save your journey, decide: Buy, Wait, or Walk Away.",
    url: "https://www.findle.global/book",
    images: [{ url: "/images/book-cover.jpg", width: 900, height: 1350, alt: "Are You For Real? book cover — sunrise between two towers under construction" }],
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Book",
  name: "Are You For Real? The Global Pre-Construction Investment Playbook",
  author: { "@type": "Person", name: "Sam Sharma", jobTitle: "Founder, Findle.global & Sam Sharma Realty" },
  bookFormat: "https://schema.org/EBook",
  inLanguage: "en-CA",
  url: "https://www.findle.global/book",
  image: "https://www.findle.global/images/book-cover.jpg",
  description:
    "A practical playbook for pre-construction buyers, investors and real estate professionals: the Buy / Wait / Walk Away framework, numbers, contracts, developer due diligence and decision checklists.",
};

export default function BookPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <BookClient />
    </>
  );
}
