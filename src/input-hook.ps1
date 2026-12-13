$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms | Out-Null

$src = @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class InputHook
{
    public delegate IntPtr Proc(int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern IntPtr SetWindowsHookEx(int idHook, Proc lpfn, IntPtr hMod, uint dwThreadId);
    [DllImport("user32.dll")] public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool UnhookWindowsHookEx(IntPtr hhk);
    [DllImport("kernel32.dll")] public static extern IntPtr GetModuleHandle(string lpModuleName);
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
    [DllImport("user32.dll")] public static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

    [StructLayout(LayoutKind.Sequential)]
    public struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public int ptX; public int ptY; }

    [StructLayout(LayoutKind.Sequential)]
    public struct KBDLLHOOKSTRUCT { public uint vkCode; public uint scanCode; public uint flags; public uint time; public IntPtr dwExtraInfo; }

    [StructLayout(LayoutKind.Sequential)]
    public struct MSLLHOOKSTRUCT { public int ptX; public int ptY; public uint mouseData; public uint flags; public uint time; public IntPtr dwExtraInfo; }

    static Proc kbProc = KbProc;
    static Proc msProc = MsProc;
    static IntPtr kbHook = IntPtr.Zero;
    static IntPtr msHook = IntPtr.Zero;

    public static void Start()
    {
        kbHook = SetWindowsHookEx(13, kbProc, GetModuleHandle(null), 0);
        msHook = SetWindowsHookEx(14, msProc, GetModuleHandle(null), 0);
        Console.WriteLine("READY");
        Console.Out.Flush();
        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { }
    }

    static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

    static IntPtr KbProc(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            int msg = wParam.ToInt32();
            if (msg == 0x100 || msg == 0x104)
            {
                KBDLLHOOKSTRUCT k = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                int ctrl = (Down(0x11) || Down(0xA2) || Down(0xA3)) ? 1 : 0;
                int alt = (Down(0x12) || Down(0xA4) || Down(0xA5)) ? 1 : 0;
                int shift = (Down(0x10) || Down(0xA0) || Down(0xA1)) ? 1 : 0;
                Console.WriteLine("K," + k.vkCode + "," + ctrl + "," + alt + "," + shift);
                Console.Out.Flush();
            }
        }
        return CallNextHookEx(kbHook, nCode, wParam, lParam);
    }

    static IntPtr MsProc(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            int msg = wParam.ToInt32();
            int btn = 0;
            if (msg == 0x201) btn = 1;
            else if (msg == 0x204) btn = 2;
            else if (msg == 0x207) btn = 3;
            else if (msg == 0x20B)
            {
                MSLLHOOKSTRUCT m = (MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(MSLLHOOKSTRUCT));
                int x = (int)((m.mouseData >> 16) & 0xFFFF);
                btn = x == 1 ? 4 : (x == 2 ? 5 : 4);
            }
            if (btn > 0)
            {
                Console.WriteLine("M," + btn);
                Console.Out.Flush();
            }
        }
        return CallNextHookEx(msHook, nCode, wParam, lParam);
    }
}
"@

Add-Type -TypeDefinition $src -ReferencedAssemblies System.Windows.Forms | Out-Null
[InputHook]::Start()

