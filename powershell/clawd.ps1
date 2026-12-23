# Clawd dark theme for PSReadLine (Windows PowerShell 5.1 and PowerShell 7+).
# Source it from your profile:  . "$env:USERPROFILE\huebox\powershell\clawd.ps1"
if (Get-Module -ListAvailable -Name PSReadLine) {
    Import-Module PSReadLine -ErrorAction SilentlyContinue
    $clawdPsReadLineColors = @{
        Command            = '#70B8FF'
        Comment            = '#818898'
        ContinuationPrompt = '#9C9C9C'
        Default            = '#EFEFEF'
        Emphasis           = '#D97757'
        Error              = '#FF2C56'
        Keyword            = '#CC7BF4'
        Member             = '#FBAD60'
        Number             = '#5EEDED'
        Operator           = '#D3D7DE'
        Parameter          = '#9C9C9C'
        Selection          = '#D97757'
        String             = '#9BE963'
        Type               = '#FBAD60'
        Variable           = '#FBAD60'
    }
    Set-PSReadLineOption -Colors $clawdPsReadLineColors
    Remove-Variable clawdPsReadLineColors
}
