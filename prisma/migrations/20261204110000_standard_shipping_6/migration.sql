ALTER TABLE "PricingSettings" ALTER COLUMN "standardShippingFeeCents" SET DEFAULT 600;
UPDATE "PricingSettings" SET "standardShippingFeeCents" = 600;
