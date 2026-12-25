CREATE TABLE `movements` (
	`id` integer PRIMARY KEY NOT NULL,
	`product_id` integer NOT NULL,
	`employee_id` integer NOT NULL,
	`type` text NOT NULL,
	`quantity` integer NOT NULL,
	`comment` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "movements_type_check" CHECK("movements"."type" in ('receipt', 'issue')),
	CONSTRAINT "movements_quantity_check" CHECK("movements"."quantity" > 0)
);
--> statement-breakpoint
CREATE INDEX `movements_product_id_id_index` ON `movements` (`product_id`,`id`);