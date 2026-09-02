declare module "mailparser" {
  import { Readable } from "stream";

  interface Address {
    value: string;
    address: string;
    name?: string;
  }

  interface ParsedMail {
    messageId?: string;
    from?: { value: Address[] };
    to?: { value: Address[] };
    cc?: { value: Address[] };
    subject?: string;
    date?: Date;
    text?: string;
    html?: string | boolean;
    attachments?: any[];
    inReplyTo?: string;
    references?: string[];
    headers?: Map<string, string>;
  }

  export function simpleParser(source: Buffer | string | Readable, options?: any): Promise<ParsedMail>;
}
