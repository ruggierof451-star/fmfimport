-- Restituisce il numero di articoli con saldi incoerenti (deve essere 0).
select count(*) from manager."InvBalance" b
where b."onHand" <> coalesce((select sum(qty) from manager."InvStock" s where s."skuId"=b."skuId"),0)
   or b."onHand" <> coalesce((select sum("receivedQty"-"consumedQty") from manager."InvLot" l where l."skuId"=b."skuId"),0)
   or b."onHand" <> coalesce((select sum("deltaOnHand") from manager."InvMovement" m where m."skuId"=b."skuId"),0)
   or b.reserved <> coalesce((select sum("deltaReserved") from manager."InvMovement" m where m."skuId"=b."skuId"),0)
   or b.reserved <> coalesce((select sum(qty-"qtyFulfilled"-"qtyReleased") from manager."InvReservation" r where r."skuId"=b."skuId" and r.status='OPEN'),0);
