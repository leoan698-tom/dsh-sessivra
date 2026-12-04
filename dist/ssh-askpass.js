const url = process.env.SESSIVRA_ASKPASS_URL;
const token = process.env.SESSIVRA_ASKPASS_TOKEN;
const prompt = process.argv.slice(2).join(' ');
async function main() {
    if (!url || !token)
        process.exit(1);
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'x-sessivra-askpass-token': token,
        },
        body: JSON.stringify({ prompt }),
    });
    if (!res.ok)
        process.exit(1);
    const data = (await res.json());
    if (typeof data.secret !== 'string')
        process.exit(1);
    process.stdout.write(`${data.secret}\n`);
}
main().catch(() => process.exit(1));
export {};
