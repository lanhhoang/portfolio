CREATE TABLE `admin_totp_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_step` integer NOT NULL
);
