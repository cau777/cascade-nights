export async function testTicketmasterApiKey(apiKey: string): Promise<void> {
  const url = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
  url.searchParams.set('apikey', apiKey);
  url.searchParams.set('size', '1');
  url.searchParams.set('countryCode', 'US');

  const response = await fetch(url.toString());

  if (!response.ok) {
    throw new Error(`${response.status}: Ticketmaster API test failed`);
  }
}
