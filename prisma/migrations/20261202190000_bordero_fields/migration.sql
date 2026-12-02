-- Dati aggiuntivi dalla risposta BRT, per riprodurre fedelmente il borderò di fine
-- giornata (fac-simile fornito dal cliente). Additive e opzionali.
ALTER TABLE "Order" ADD COLUMN "brtParcelNumberFrom" TEXT;
ALTER TABLE "Order" ADD COLUMN "brtParcelNumberTo" TEXT;
ALTER TABLE "Order" ADD COLUMN "brtServiceTypeCode" TEXT;
ALTER TABLE "Order" ADD COLUMN "brtPricingConditionCode" TEXT;
