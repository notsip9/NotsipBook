import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function getLanIpv4() {
  const interfaces = os.networkInterfaces();

  for (const network of Object.values(interfaces)) {
    for (const address of network ?? []) {
      if (address.family === "IPv4" && !address.internal) {
        return address.address;
      }
    }
  }

  return "127.0.0.1";
}

const lanIp = getLanIpv4();
const templatePath = path.resolve("infra/coredns/db.notsip.book.template");
const outputPath = path.resolve("infra/coredns/db.notsip.book");

const rendered = fs.readFileSync(templatePath, "utf8").replaceAll("__LAN_IP__", lanIp);
fs.writeFileSync(outputPath, rendered);

console.log(`Rendered ${outputPath} with LAN IP ${lanIp}`);
