# SRM Moda — District Dataset and Checkout Address Flow

The checkout address block is being rebuilt around a pincode-first flow:

1. The customer types the pincode.
2. `GET /api/v1/pincode/:pin` resolves it through the India Post directory, server-side (no CORS problem) and cached for a day.
3. The district and state fields fill themselves from the answer.
4. Both fields remain editable, and both search the full district list as you type, so a customer in a district the directory does not
   know can still check out.

The dataset below is what the district suggestions are drawn from. It is a convenience, never a gate: any district can be typed.
