import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { listChains, planRegistration, makeReceipt } from './routes.mjs';
import { planShape, receiptShape } from './schemas.mjs';

const server = new McpServer({name:'konbini-print',version:'0.2.0'});
function result(data, qr) {
  return {
    structuredContent:data,
    content:[{type:'text',text:JSON.stringify(data,null,2)},...(qr?[{type:'image',...qr}]:[])],
  };
}
function safe(fn) {
  return async input => {
    try { return fn(input); }
    catch(e) { return {isError:true,content:[{type:'text',text:e.message}]}; }
  };
}
const annotations={readOnlyHint:true, openWorldHint:false, idempotentHint:true};
server.registerTool('list_convenience_stores',{
  description:'List supported Japanese convenience stores and their official document print providers.',
  inputSchema:{},annotations,
},safe(()=>result({chains:listChains()})));
server.registerTool('plan_print_registration',{
  description:'Map a selected store to the official browser workflow. This tool never uploads or registers a file.',
  inputSchema:planShape,annotations,
},safe(input=>result(planRegistration(input))));
server.registerTool('format_print_receipt',{
  description:'Package a previously observed vendor print number, displayed expiry and official QR image. This does not register or verify against the network. Never encode the number into a replacement QR.',
  inputSchema:receiptShape,annotations,
},safe(input=>result(makeReceipt(input),input.qr)));
await server.connect(new StdioServerTransport());
