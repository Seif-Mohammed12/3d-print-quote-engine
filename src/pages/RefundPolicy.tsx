import Layout from "@/components/Layout";
import SectionHeading from "@/components/SectionHeading";

const RefundPolicy = () => (
  <Layout>
    <section className="pb-20 pt-8 md:pb-28 md:pt-14">
      <div className="frame">
        <SectionHeading
          title="Refund Policy"
          subtitle="How refunds and replacements are handled at 3D Print It."
        />

        <div className="ruled max-w-[68ch] border-t border-border text-[16px] leading-relaxed text-muted-foreground [&>*]:py-5">
          <p>Last updated: December 29, 2026</p>

          <div className="space-y-2">
            <h2 className="mb-2 text-lg font-semibold tracking-[-0.01em] text-foreground">1. Deposits</h2>
            <p>
              Every order needs a 50% deposit by InstaPay, Telda or mobile wallet before we confirm and print it. The deposit is{" "}
              <strong className="text-foreground">NON-REFUNDABLE</strong>, with one exception: if we cancel your order, for
              example because we can't make it, we refund the deposit in full. Defective items are covered in section 3.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="mb-2 text-lg font-semibold tracking-[-0.01em] text-foreground">2. Custom Items</h2>
            <p>
              Custom-made items are non-refundable. Refunds are not provided for custom products unless
              the delivered item is defective.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="mb-2 text-lg font-semibold tracking-[-0.01em] text-foreground">3. Defective Items</h2>
            <p>
              If your custom item arrives defective, contact us within 7 days of delivery with your order
              code, photos, and a brief description of the issue. We will review and, if approved, offer a
              replacement, store credit, or refund at our discretion.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="mb-2 text-lg font-semibold tracking-[-0.01em] text-foreground">4. Non-Custom Products</h2>
            <p>
              For non-custom catalog items, requests are evaluated case by case based on product condition,
              delivery status, and applicable consumer protection requirements.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="mb-2 text-lg font-semibold tracking-[-0.01em] text-foreground">5. How to Request Support</h2>
            <p>
              Email 3d.print.ittt@gmail.com with your order details and the reason for your request.
              We aim to respond as quickly as possible.
            </p>
          </div>
        </div>
      </div>
    </section>
  </Layout>
);

export default RefundPolicy;
