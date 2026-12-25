import { z } from "zod";
import { objectIdSchema } from "../../validators/common.schema.js";

export const checkoutSchema = z.object({ orderId: objectIdSchema }).strict();
