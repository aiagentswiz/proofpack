#!/usr/bin/env node
import { Command } from "commander";
import { registerListCommand } from "./commands/list.js";
import { registerRunCommand } from "./commands/run.js";
import { registerVerifyCommand } from "./commands/verify.js";

const program = new Command();

program
  .name("proofpack")
  .description("Receipts for AI coding agents")
  .version("0.1.0");

registerRunCommand(program);
registerVerifyCommand(program);
registerListCommand(program);

program.parseAsync(process.argv);
