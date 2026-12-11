//+------------------------------------------------------------------+
//| SuperTech AI native MT5 tick publisher                            |
//| Read-only: publishes quotes only; never sends or manages orders. |
//+------------------------------------------------------------------+
#property strict
#property version   "1.00"
#property description "Streams each MT5 OnTick quote to a local SuperTech AI relay."
#property description "Add 127.0.0.1 to the MT5 terminal's allowed socket addresses."

input string RelayHost = "127.0.0.1";
input uint   RelayPort = 8765;
input uint   ReconnectMilliseconds = 1000;

int g_socket = INVALID_HANDLE;
ulong g_last_connect_attempt = 0;
ulong g_sent_ticks = 0;

void CloseRelay()
{
   if(g_socket != INVALID_HANDLE)
   {
      SocketClose(g_socket);
      g_socket = INVALID_HANDLE;
   }
}

bool ConnectRelay()
{
   if(g_socket != INVALID_HANDLE && SocketIsConnected(g_socket))
      return true;

   CloseRelay();
   int socket = SocketCreate();
   if(socket == INVALID_HANDLE)
   {
      Print("SuperTech AI stream: SocketCreate failed: ", GetLastError());
      return false;
   }

   if(!SocketConnect(socket, RelayHost, RelayPort, 1000))
   {
      int error = GetLastError();
      SocketClose(socket);
      Print("SuperTech AI stream: local relay unavailable (", error, "); will retry.");
      return false;
   }

   g_socket = socket;
   Print("SuperTech AI stream connected to local relay ", RelayHost, ":", RelayPort);
   return true;
}

int OnInit()
{
   EventSetTimer(1);
   ConnectRelay();
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   CloseRelay();
}

void OnTimer()
{
   if(g_socket == INVALID_HANDLE || !SocketIsConnected(g_socket))
   {
      ulong now = GetTickCount64();
      if(now - g_last_connect_attempt >= ReconnectMilliseconds)
      {
         g_last_connect_attempt = now;
         ConnectRelay();
      }
   }
}

void OnTick()
{
   if(g_socket == INVALID_HANDLE || !SocketIsConnected(g_socket))
   {
      ulong now = GetTickCount64();
      if(now - g_last_connect_attempt >= ReconnectMilliseconds)
      {
         g_last_connect_attempt = now;
         ConnectRelay();
      }
      return;
   }

   MqlTick tick;
   if(!SymbolInfoTick(_Symbol, tick))
      return;

   string payload = StringFormat(
      "{\"symbol\":\"%s\",\"bid\":%.*f,\"ask\":%.*f,\"last\":%.*f,\"volume\":%.2f,\"time_msc\":%I64d,\"source\":\"mt5-on-tick\"}\n",
      _Symbol, _Digits, tick.bid, _Digits, tick.ask, _Digits, tick.last,
      (double)tick.volume, tick.time_msc
   );

   uchar buffer[];
   int length = StringToCharArray(payload, buffer, 0, WHOLE_ARRAY, CP_UTF8);
   if(length <= 1)
      return;

   if(!SocketIsWritable(g_socket))
      return;

   int sent = SocketSend(g_socket, buffer, (uint)(length - 1));
   if(sent != length - 1)
   {
      Print("SuperTech AI stream: local send failed; reconnecting. Error ", GetLastError());
      CloseRelay();
      return;
   }

   g_sent_ticks++;
   if(g_sent_ticks == 1 || g_sent_ticks % 1000 == 0)
      Print("SuperTech AI stream: forwarded ", g_sent_ticks, " MT5 ticks.");
}
