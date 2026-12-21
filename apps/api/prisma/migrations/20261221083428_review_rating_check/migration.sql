-- Hand-written: stars are whole numbers from 1 to 5 (the API checks this too).
ALTER TABLE "Review" ADD CONSTRAINT "review_rating_range" CHECK ("rating" BETWEEN 1 AND 5);
