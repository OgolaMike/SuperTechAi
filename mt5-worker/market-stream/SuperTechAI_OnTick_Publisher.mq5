// SuperTech AI — MT5 event-driven quote publisher
// Read-only: publishes OnTick quotes only; contains no order/trade functions.
#property strict
#property version   "1.0"
#property description "Streams each MT5 OnTick quote to the SuperTech AI market gateway."

input string IngestURL = "https://YOUR-MARKET-STREAM-WORKER/tick";
input string IngestToken = "";
input bool   PublishCurrentChartSymbolOnly = true;
input int    RequestTimeoutMs = 1200;

ulong publishedTicks = 0;
ulong failedRequests = 0;
long lastPublishedMsc = 0;

int OnInit()
{
   if(StringLen(IngestURL) < 16 || StringFind(IngestURL, "https://") != 0)
   {
      Print("SuperTech AI stream: configure a valid HTTPS /tick URL.");
      return INIT_PARAMETERS_INCORRECT;
   }
   if(StringLen(IngestToken) < 24)
   {
      Print("SuperTech AI stream: ingest token is missing or too short.");
      return INIT_PARAMETERS_INCORRECT;
   }
   Print("SuperTech AI event-driven publisher ready for ", _Symbol,
         ". Add the gateway host to MT5 Tools > Options > Expert Advisors > WebRequest allowlist.");
   return INIT_SUCCEEDED;
}

void OnTick()
{
   MqlTick tick;
   if(!SymbolInfoTick(_Symbol, tick))
      return;
   if(tick.time_msc <= lastPublishedMsc)
      return;

   string body = "{\"type\":\"tick\",\"data\":{"
      "\"symbol\":\"" + _Symbol + "\","
      "\"bid\":" + DoubleToString(tick.bid, _Digits) + ","
      "\"ask\":" + DoubleToString(tick.ask, _Digits) + ","
      "\"last\":" + DoubleToString(tick.last, _Digits) + ","
      "\"volume\":" + DoubleToString((double)tick.volume, 0) + ","
      "\"time_msc\":" + IntegerToString(tick.time_msc) + ","
      "\"source\":\"mt5-ontick\"}}";

   char payload[];
   int copied = StringToCharArray(body, payload, 0, WHOLE_ARRAY, CP_UTF8);
   if(copied <= 1)
      return;
   ArrayResize(payload, copied - 1); // remove terminating null byte

   char response[];
   string responseHeaders;
   string headers = "Content-Type: application/json\r\n"
      "Authorization: Bearer " + IngestToken + "\r\n";
   ResetLastError();
   int status = WebRequest("POST", IngestURL, headers, RequestTimeoutMs,
                           payload, response, responseHeaders);
   if(status == 200)
   {
      lastPublishedMsc = tick.time_msc;
      publishedTicks++;
      return;
   }

   failedRequests++;
   if(failedRequests == 1 || failedRequests % 100 == 0)
      Print("SuperTech AI stream publish failed. HTTP=", status,
            " terminal_error=", GetLastError(),
            " published=", publishedTicks, " failed=", failedRequests);
}

void OnDeinit(const int reason)
{
   Print("SuperTech AI publisher stopped. Published=", publishedTicks,
         " failed=", failedRequests, " reason=", reason);
}
