import { useEffect } from "react";
import InstantQuoter from "@/components/InstantQuoter";
import Layout from "@/components/Layout";
import SectionHeading from "@/components/SectionHeading";

const TITLE = "Instant quote · 3D Print It";
const DESCRIPTION =
  "Upload an STL and get a 3D printing price in EGP. Pick material, quality and quantity, then order as a guest. Printed in New Cairo.";

const Quote = () => {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const siteDescription = meta?.content;
    document.title = TITLE;
    if (meta) meta.content = DESCRIPTION;
    return () => {
      document.title = "3D Print It";
      if (meta && siteDescription !== undefined) meta.content = siteDescription;
    };
  }, []);

  return (
    <Layout>
      <section className="frame pb-20 pt-8 md:pb-28 md:pt-14">
        <SectionHeading
          title="Price your file"
          subtitle="Upload an STL, pick the material, quality and quantity, and see the price in EGP. No account needed to order."
        />
        <InstantQuoter />
      </section>
    </Layout>
  );
};

export default Quote;
