# Colors for the line you type in PowerShell, by huebox (https://github.com/nikitao13/huebox).
if (Get-Module -Name PSReadLine) {
    try {
        Set-PSReadLineOption -Colors @{
            Command            = '#70B8FF'
            Comment            = '#818898'
            ContinuationPrompt = '#9C9C9C'
            Default            = '#EFEFEF'
            Emphasis           = '#D97757'
            Error              = '#F17778'
            Keyword            = '#CC7BF4'
            Member             = '#FBAD60'
            Number             = '#5EEDED'
            Operator           = '#EAECF0'
            Parameter          = '#9C9C9C'
            Selection          = "$([char]27)[38;2;239;239;239;48;2;89;52;42m"
            String             = '#9BE963'
            Type               = '#FBAD60'
            Variable           = '#FBAD60'
        }
        # Suggestions, in versions of PSReadLine that have them.
        & {
            $options = Get-PSReadLineOption
            if ($options.PSObject.Properties['InlinePredictionColor']) {
                Set-PSReadLineOption -Colors @{ InlinePrediction = '#828282' }
            }
            if ($options.PSObject.Properties['ListPredictionColor']) {
                Set-PSReadLineOption -Colors @{ ListPrediction = '#D97757' }
            }
            if ($options.PSObject.Properties['ListPredictionSelectedColor']) {
                Set-PSReadLineOption -Colors @{ ListPredictionSelected = "$([char]27)[48;2;89;52;42m" }
            }
        }
    } catch { }
}
