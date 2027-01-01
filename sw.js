'use strict';
const app=new URL(self.registration.scope);
const icon=new URL('assets/icons/arevchat-pwa-192.png',app).href;
const offlineLogo='iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAbuUlEQVR42u2debRlVX3nP789nHPvfVPNVRRjFVDKqCBoEFFRtB1A7W6HiOhS42rbXkm66ZW0vUxnaSealRhjNE7phVEToxlIWE5BVxBnECwRpFQICMhgFVDzqzfde87ev/5j7/Pe5fmKKqj7aiAc1ubdOve88875/ubf/v32Fg7tYfIIgPadd8Aa4DTgFGADsA5YCywHxoDhefeaAHYD24HNwD3AHcBtwE+BB4G673oBLBDzOCSHHKK/azPg/S9+HPAc4NnAORn00XztgRwBGM/E+CFwPfA94L55jCD52ifsIQuAuQ64HLgmc68uMELm3NDHrbqX0Xzf/zsqIvOv253/5uX5GeYzhzzRgHd9//bAJcBVmTP7gamBqg9sHcQQkYYoVf4b/d+P52e5JD9bvxo84gnRz/HDwFuBmxYAfaCA78fol5L+8zflZxzeyzscUVxv+jj+LdkYzlcrBxP0RyNG3ecIaH7Wt/RJhDmSpKGfY14K3LAAt+thOuZLxQ35HY4Iaeg3sscCnzuCgN8XIT6X3+mwNdKm7/Prs4vXvMiRBPxChGie/778bgu982GhcoaAj8zjen2CjP53+Uh+18NCJTUPsAG48QnC9fsjDTfmdz6kRGh8++f2qZzqCQj8/FH1qaTnzsPioIP/emDPE1Dl7K9K2tNnF9zBVjtv6HuQf0/gzydCnbE4KOqoofJlfYFU+HcIfr9daAK5yxZbEhrq/vqT4O+VCL++WJJg+wzuxJEI/gIZ0cUgwkSfYR4YEZqA46Q80aFPcv5eiaAZo5MGFaw1SbUOsPHwM7iiMm8cYqlpsNmYMTvgJF4jRh87tH5+Atdg1eJUMHsHDdRg1IpTiz0gojxOtdVg9LEDVUXNL77uUIEvGDW4hb8XUStOC9vS0rbVm1KtOEUWuo+oEzdwCdkPIrxuX0SQfZw/Ks+jrjl4c8iCwaBEtJmnF+Eot46T/Fms909jXbGBVe4oRuwYHdvGG8GYQNRppsJOHq63cHf3dm7r3sKm7i1s7j0wx1Viidp378U5mps/mOe3t8w7v08C2GxUPgdcmj8vepBhxBI1zD7ZycW5PLP1Cs7yF3K8P5MxGaFlcimFgDHgFJyBwkFBGm0DLUn6aKfsYFP9A64ev5ov7LyKzb1fzhIi6KLOwTeYfT4Hag2m+yRAc+GLga9l98ouNs8n9ohY43lW59Vc2Hozp7rnMSYlQSGogu1hJGIxeASP4EQpjOAyMTyKRxNRrGHIeoY9eAub41b+cfzzfOThj3D39F1Z0nQxpSFkQ/wS4F8XIoIsQBDJjHQdcHYmwKLlvg2WmJ/pnJFX87LO7/IU90wkQE8rlBqHwRmDQ/CiOAGrgtcEfDonOIVCwEsKR62NiTBExMKQKxguhIe7W/mj7e/jww9/OL+0LBYRGux+BJwP9PrsxILGoSlUeiPwXxdT9QiCEUMksrZ1Bm9a/RleOfIuRvRoJkOXbgwoIH3FCaKZQ0SwClZBBARNaknTEDEg6fo06ywQhDrWTFQ9RmQJlwy/hDP8GXx9+utMx+lZaViEWcIAHA3cDdzMXE3Ur0hA83k4X7g+Xzhw7hcxqKaarAtW/Tdesfx9DMclTHdnMJVgg4GYwHSa1IzNM+Qe8FYoNHN6Hp58LYpHMDadN0QMMc+XKtaANYqJkZXlENfNXM8lmy9md717sdRRzNjeDZyVo+VZg2wX4P7LgDcvlu43GXxv27x+w8d5+ZrfJ0RPt+5i1KERNEBUyVBodkiz4c0WQ4wmKULSf/m79Fnzp+ZNJXlVUYkaiDGCKpOhy6mtk1jfXs+Vu69ERBZLCiKppPLn86VgPsAl8Clg1eDdTpnl/JFyFb9x9j9xzsrXMD4zA1EBS4iKxgR4VEG130jLrIEyklSPUcFKo4bSy1jSPwSQIEiUdH9NI2ogEohERIWZWPHMzln8gru5eeoWLHYxjfL6jG89P8/TUOQi4IzFUD0igmpkrL2Wd1xwNaeuuYjd9QziLGoNwUDMI1gF0aS6EYIoAaVWqLNHFIKkz1HIDD1bZESWIkVRVYgCUYiqqEKIUGuk0kAvBHoh8rsr3knHdoiLU6dr8qOdkTHWhvnNvADhbfOt9CB1/nBrJW9/8Rc5Yc0zmIjTGGcT4JLAwgBW8s9MBJQokYASNdeLqFBHpY4NQZLKiirUEUJWXyr5ZRQ0ChJNPikQDDGme+6pZji1fSrPX/J8FMXKovgdDa5v68e8KQ+PwPHAi3hkVdtAvB0BnG3xG5f8HScefw6TTGBKB05RrzmayqA7EJ99SQ/iGuUvqElRcczcHlRn88CBSNAUP6cxlxxC0iuJWozaWZWGGlSVrqbMwfOWPm8xA/4mMfeijHUkxZKzYP+nXG4RBvkEYgxRI6956Qc545QXMlFPYgsPNoJXjFdsAaYEWwq2BCnBlIpppSFOMTYiNiImgFGiKFGg1pBUiUZ6pFGnTFqTxUAMWAviDMZYHBaLSe4qJl0gwnFDx80GhIvieSdshzLWAMb1AX7xYribMQaeec4beeEL3sHE9mlsyxMDiM8js7Bo0tcGwWHwxlKqoVShBFxkLtCKYEI2uppoaWP2+wOEGAgaqSRixcx5T6KIGqK6JAWiWKcJBQfO+b1kbPZu14BkZ/bjfN9xMfAhILj8544Fzh3UJEIDPigrVq7jtZd+gJ6pMK3k2dgatAapFQ1g1VJaS7sQygBaV/TqCWZmJhjvTjLRm2SqmqZb9ejGGVQjqsmLcSKUxjAiQyx3Y6yQMda41aykxUiW815OTlprMLPelSAWxCumCNCB3dNbZ6WWuGjGmIz1McD9zQTyBTD7vAPT/6rKq9/wx6w6dhW7t0xhW45QQ3QB8ZaRkZKyBXGyx86dD3LvjofYvH0L2yZ2MjE1RbeuCaF5cplNGWiObQSDYlCEihlmZBvB7MKZ3SzzU5xensBLWq/iPH8+RqA2PbyxRCOJSy1JDRbAEtg0OQ7ikVj1aWF91Pd7LOf7YoKRjPnnGwKcNy93cWBkNpYYA2c+48Wc96JXM7G9h2t56ipgCsPI0jbqarb84i5uv+MO7rr/XnbsHqeqayyONiUFBaUpaRuHF4uR5MF4LXHSASJd2cFuvY8d3M5ObmNcf0Ev7iKEABVcPwVXyJ/x0qH/yB+t+AAn2nXMuB7e22TQDRgP5ZCnO1rxzTsm4ajLMFO3ILtuRmcjj4E6hQ3G5zUEcINWP6oRYywvf+PvYUoDNqLWMrK0Rb1zhls2buTGG3/EvfduIcZAmxYd22LUdvBYHA6nFovDYLBaUOoQjoKu7OAhrmezfp9t+hMm48O/AtBsfCxC1MDVE1dxa+8mvnTCVzmtPIUpV2Fdzmt7pb3c8PVqE5se/jfs8DGElW/GLT+NcM/niVEXUw05B6wGTh6U/9Vw/+nPehGnnHcB4w/OUAwXtIcNP/7WrXztqu9y372bKXAM2ZLCeWwGW7DJBGuBweLUM8RSrIHt3Mr9fIMtupEp3fYIzOfS2Zr/H9PX+Rovngd69/KWBy7l26d9l7LoEKwmJ6AQWAkfvP6LaBUQiYRqHD3qEvzoUVQ//gBRTQomBiMJDcYnA6sdcDqp7XMgBGjC+Atf8zZqoBzz9B7ewz9+5Nts/O5P8QhL/LKkvSN5BtdhKXAUuOwktnQJhTi2yg+4iy/wYLxp9v0XAvzRvJRKK7x4fjx1C/88cRVvPe5NTNADK3SO8ly1+wa+etdG7PAqohpEHLG7nWrNyyl9zcwP/hyVhggDI8AYcLoDTu2bKLAH5vkIGiMrj1nHSc+6CEphy6aH+Nt3f4etv9zBWGspogFCwGqC0SJYPJYCwWHVM2SWs8fcwc3x0zz0CODtbIi1P/mafmOooogK1+z5Gm8deRP0lHLU8/DIHn7nmk8jbghsC7UFGIfYFtrbRb3hzbQmf8L0T69J8YIOxDtqsD7V9amfAQRdFg01ZzzvYpasH+PnX72fT/3ODdTTkSWjY2jVw8aUHrZZUzvASYFVg6ekZUa4W/6BO8NnCdqbjaWTWgn7dNP35oM388APdB+gsgE3bLFrAm+/9j3cs20rdslqom2DGwLXBtdCnKHqKe75v4+9/wbC+ESK7HRgduFkw7w+2eYFHpf6iQmgM1/6Urb9fIbP/N6PUVoMDXUw0eGlxEubQoYoZIiSIQpGcBSUjOClzU94P7fXf0XQXlY1OtDItKs9QhloHeu4/Lrf5gs3/zV+yfFE24FyBHwnDVuAbSP1FFX7NMoLcnGIDDRHuc6Q2v8P2ANK2U5laOlyjnrq07nyvXdS9dq0OwUGj7NtnLTxpoWXFo4WToZwtPA6jBXPT/hDNodvILkN6/EArzmiXignBbBqdAWt4wv+1/feyYe//wl8a4RQDEO5BIoRKIfAtcCVSR35gjBeIeddhmnZFKAdeKKmwXqtAVb0c70+XvHKnLH+3Kdz70bHPbdMMbq0jYktnC1xpqQwbby0E+jSxlPiaNE2y7idP2NruDHr+TBo33vWZoyMjPCb1/4mf3rd+7EiROfRzjJojaVRjkIxBEUHfAuKFtqtCEefhT3t9EFLwQpHWo9hMPl+YGzVifzsm0K75bFiEEvy6SXibJoKTFOCFoPSYSl380keDNf2gb8Is+PZeF656UpCDBhxBK0xUkK5PKXBy3YaRRuKBD5lG6mF0B7FPuM8qpt+nAkwELU46oBhbZIjBxR8pZ8zE2vpbStoD7VwvRpjDTYErFFcVJwoRgRjlEKHmNJ/487qCsjFWIt9JPDnJuCltRrtrADpomUHKdvgSyjKRADnwRZoAZxyZo6LD1g6Z+ff3WPM4j2KAY6Igd6eVZja412BDTYNU2NFcUZxNoVbJkTa0uGW6qNE7fa5mIt/RI2zakSWPhXaY8AkUnbAZeDLIhHCl6AFOgK6/oR8g/iYbePeDjdgRcvMxBCjzoF4nHFYY7DGYY1iY0zzLigtM8b2cB0P1d/LSbWDvFKMRozxsOrX0LKFiEV9gfgMfFFAUaJFiYiDtaDbVqTrNAwsR+T2M4u3X1KlCvXUNOUyh1qf1I4xGBNwNmJjKi8xEinpcF+8CiXmaCDm+SEWKxXc96gWNCDLnkFcfjaiM+CHEe/Be/BFIkBZgBSYtYZ4NLjtHrGSptT3E/99YepIdSrD+XaP2w4kUYN6+l5ahRCsTzU4UmGNJBUkYKziKajigzxYfXsuMFy8HPyC6tdgMKf9FlXZRtSgrkCcg8JDmQlRegSLPU8JJRDqQQVhDdYThrRezoDuCTOTt1JYpbQlpXEUUlBKi1JKvHi8ODpmlAm9iyl9KEmOTeAXJz6V8pzzm6zeImCfph9FA/aM/0F9zAvTFGfRngO+yBLQKtDaU54LcUPm+plxYoiP9DoO7Bg3wLZBpaABdu24Eak20ynalNZR2pLClhTiKcVTiKUtJXvCHQkT5yEEWs9+Ae7L30JPOuURccXAuF4saEQ04E/7bcLT/jcappOv7wvEl7OqR8sC7XpaT1PqF1hCF6QNsvmXidHswKomthlSTxODcGxFLL3uNrZv+zKjLU/LQss5CrEZfIeTNCk+HX8JxiB1j86rLiP+zdV0/Wq48/ZZIzkQ0CWXPGnAdo7BP/svqc96DzHMJD3vGuBLaLVQW2Iqy/D5gXCxpc71zWKB225Lci4HHAo3L7fZkVYXHJAKSqrtzns+xhmr34j3BdQBYy0ml/3FKJigBBMgRjovfi29P/40vV2Ci9UBJmRlTnI0JEMLmNZazPo3oBveTG/4GAh7kuQ5B86Ct6hx0LN0VkF5UWTydEfVzbm30mIq0Jt/MEj1A3CPA+4c3BxwRDDsGP8Jt9/3UX5t7TuZmpnA5rIPMFQKiOJmBNlwAuF9V9DbLZg9XcySDrJ0zVwtyT6FMk8ZimSJSZwOYNwoZvn5sPbl6NqLqEeOQ3UCqj1IUYA34AyKh56lPQadc5T6PMuuUYtORIwTolVoO9wD9xM2bhy0l3anA37GQMvQFRHDD+58L09ZciFHd57JRG8CsZ5gIrWBXm8PS8oN+P9zBbWM4nfMYKOlmALOuZju1/9hNrWxIOCzc9tZ6vKFtjgeO3ousuwC4ornEpeuJxYOdAp62zHOob5A1ULXYiphZJXSeTrUZxvGVzp6PUH2KOKFaJK2kBLk2n8ljI8n/R8OOGZp5l9+JqTa9VuBZQfqis7ZglSKuHxoHf/lzGsZ7q1j1649xGnDVDVNvXUXt79phB/999WY+6pUhh6gQChtYNu7X8bEpm8gxs5JvMZfcbytXU5RnIkfehZ29HwYOZ16aDVVSwhmmminUadEa0mz8CDW0F5mGD3RUZzmmT7RMD5i6VaSaOqBIlfq5U4P1zHYF19E95vfGAQBGox3AGc2S0p+D3gWAyxLaYiwunMybznpiyzpnsLW8XGmJycZLya5/opjGLcWM67YINgouBhoOU8xtZUHPvE2dtz6lUcwvzWjeHsqLf802q3nUrTORMujCUWbqqjo2Rl6pkvPRmpj86S74IdgeIVh5ARP+0RPfULBnmWWXWLoVbnp0gGFoD79pFDEKLrU07r++/Sef8FsWfsBpiEajG8EnuNIHu7GQRMg2QPLQ1N38vHbL+RVK/+Ck/1r0cmaBy4UdKigc18NtWBrMEGxanBa4+wqnvr2LzNx8z+z/Yd/z8S9Bp08G4kbsHosPi4ldj3ToSJ0txOcEAuDtg1mWBgZFoZWQnuNpX1siT3KU6/0TA85toowHiL1DkVMxBSgTuY6aZoKTiuoScEjH/gTYgiPmfv3EgU3GG8E6kbdXErqiBx4P1h/N8zZI2/k7O7l/PxdG9jylDb6YECDIDXYACaCU8Wq4hDabU8ZwExA3DVFtXMXcWaGulcTo2BLh2mVaNvBsEHGHLLMoWOOXscyXRomBSYiTBKpDNQOYm610f62mwIoBW0JtEBsQFcUtP/la3Rf8fLkDgzG+DYYvwH4fEOAY0kLXI8Myg78ymxU7g9YsuwUTvmDjUxWbXQyQA1aC6ZWJApWI1ZzZ1gMiIK3BusM3lmcgai5ONcKtYMqeZB0BWZEmTHQM5GeVYKH2kOvFEIB0WXgiwy8k9SW0gZaoKUgLUXbUMQZuODZ9DZtGlSqpMF2D2lh8vubDrgHski8gEVoTdLsGRm1dI4/kRHahB0VsRK0klzkD1LHVC8fmxYjgwC9ANp0tqik8vPMzbUVai8Er4QCKg91AaEQeh5qkdk1M9MyrYo4ma2Mm33TXP4uNrfLjhTYd7yT6U2bBuX50Iftxoy5uHyiBr6SCbBoSbBIzdHHPo+hScP0eCDWDq10tlA3dWoIElN7o+bGi0BqwggCwShqIBioqwR41TRrRKiipGtD6oSJSKpuy06UqKSeMZfKVJqeJ5XUh6CxxqwqKT5xBd2//Pggwe8/vpLZwbm+aOcq4A9J9esDV0OaA6SjVp6D3w6daUPsQayUWAtakfq5FGKdWpNUlZi7iKvUaZo42kCwUFuoqkhVWOpaqYNSqxAiaQarabrTnDu2oCH3jCHptJnN0aFaI0eXtL70FXqX/xZxsBnapi1pMmMNSSPOGoV7SUu6v3LgaijX0oyOHcPazulM7oqMTBvqilkihAyMhsTNEqGWpgNGUjOGKJVAZTMBDFTe0NPE/RFDIPWB0XTGCGAUtbl/QFJzsTSejlNwEZWIrC1p/8vX6F12KXW3O+gaoAbnazLWBnKs18ftn+wLNQd2mOxYHbfybFbF5bQnuozMwFgXRisYqWC0p3S6UPaEoge+AtsTTA9MrVCBVhBrJdZKqKEOQhWhriMhpO+omRt9Ow6IzjGDWkUdqE+uqHqwa0vaf/tZeq/7z9R79iSjq4Ntlcvjk/2Yu7kZEQT4OrCJVC86OJdUkmo5cfnZLK2EyV4GMQgakpqYCYFugCqCj5ZuM+mkEKJimt7U3MCZGx+ThohAzEFP48/31xkIuf8s9QSIy24oEV1W4Dvg3vseuu//v8lYiwx6cqhp1t6UMZ7drcM9glGhS2qd+SsGuK9KUzF32sqzGOnBkmAQTcZRg9I2Be1Oye4e7KhhV6/HZKxSEg8hau5oNLlBLy9TEJH8UzEC0TR6XeY8nNk+Jpn7LBEtS8xaKO65Ff7gfzL9nWvnuF4HXpLetP1+KGNsFyJAQ6UrgXeRmooHIAWJwwtXctLwBto9WGMMQRVvLas7jqreyXUP/B0/eugWjlt+CWvG/gMzMsTOWtEwkybsm4yqJH9KJLUYNa2ttc3ekZfUeVnkLkuvOehKTWU6XGLWgB/fiv3gX1B95kPUkxNgLMRFKQxoMLwrYyv9zO0WsNJ7gPeROrrjIBSfAstaqzjar6GOkVIiK4ZatKxy9d3/j7/e9Kfcs/uu9Av3XcGxY+dy6uo3cMyKV7F66HgmgV0BJHZRCbmXWBAjiJPZhr/U2hoIHtSnbr5YWOgUsAzsKLhd92M+9VnCF65g+pe/aLJ6i+Fqzuf+92VsH7FkzaIvV2Mktak+bfUz+JtXfp+661lawk1bvsWf3/xurn/gO/k6m9XNXFli2y/luJUXcczqlzE88hxk6Hh6pWfCwKTAjINuAb1CmW4JvRKqFlQdqIdBhkEKMDPbsPd/D934JcINX6betW0O+MeYYHuc3L/X5WoWfcGmprHuhLH1XHPpTYx3t/HRH76fz9x6RWINSQVZ/Ykrybpf+1a08m6YZUuezsiSp9NecgZ+yfHo0BpCe5ReWdIthaoIzJgJZnQb9cxm4oO3wZabiHf9kLBzS98iPYsOPH3OzaMu2PRoEwYwtwvGAS5VmRbLO3XVqbp8aPnsOSN2H4v2iYpYlQWuE1BrnHo/or5cpr61XH1riVpXqojMrlJA3yJ/WJt+Hty1pT83D9PH5LOuzZP2+9q/a9/LTva9uN0H8Hu/h1ERlwmyDyDFKMYpZv9AF5FBrq7b4LU5Y/i4YquBL1tpxAx46Uh55BDZN2EODgH2e9nK/SXCIV649Yjc4OGAF25tVNFhvHTxYbunwMCWLoYnF+8+pIt3z1dFR+zy9RycPQQWZfn6+UR4cgOHQ7CBw/zUxZNbmByCLUzmS8KTm/gcgk185kvCk9tYHYJtrOYTYWAbucnBSxMc8Ru5zVdHT9itDPuY4rDbynA+ER73Zp6HM+fnZztsN/NkgYDjMW9nexgT4IjYzrY/bfHkhs6HwfHkluaHiTQ0IuqBtwC3LfCi8TAAPS7AGLflZ/Z96kY4Ao9+jhkG3grctIBPHQ4yMeIC3K752d6an/WI4/pHk4Z+P9kDl5DqI8cXIEa1CARpAK8WAH08P8slfRzf+PbCE+iQBbhpHXA5qV5y9z70ctiPqdE4j7v3Zm925795OfOWbDvYRlYOoWpqAGuO44DnAM8mbX62gbSY1IGqgJC5/A7SpnTXk3ri7pvnUsr+Viw8EQjQ/+Kmj1P7xX8NqYvklEyMdaQJ7uWkNTeH591rInP29jwpck8G/TZS98+D9G0d0ieREQ7SQkULHP8fbAIakgZ0mwUAAAAASUVORK5CYII=';
// The entire screen is self-contained so it works even without a network.
const offlinePage=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#06110e">
<meta name="color-scheme" content="dark">
<title>ArevChat</title>
<style>
:root{color-scheme:dark;--text:#fff7e6;--muted:#c3d6c6;--accent:#f7cf80;--line:rgba(246,215,147,.25)}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#06110e;color:var(--text)}
body{min-height:100vh;min-height:100svh;display:grid;grid-template-rows:auto 1fr auto;padding:max(22px,env(safe-area-inset-top)) max(22px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(22px,env(safe-area-inset-left));background:radial-gradient(ellipse at 88% 4%,#1d523b 0,transparent 58%),radial-gradient(ellipse at 12% 95%,#182f24 0,transparent 47%),#06110e}
header{display:flex;gap:10px;align-items:center;max-width:460px;width:100%;margin:auto;letter-spacing:-.9px;font-weight:780;font-size:23px}
.logo{width:38px;height:38px;border-radius:13px;display:block}
main{display:grid;place-items:center;padding:32px 0 38px}
.card{width:min(100%,400px);padding:36px 25px 27px;border:1px solid var(--line);border-radius:30px;text-align:center;background:linear-gradient(150deg,rgba(36,77,55,.9),rgba(16,37,29,.96) 62%);box-shadow:0 28px 80px #05050c58,inset 0 1px 0 #ffffff0c}
.symbol{position:relative;margin:0 auto 23px;width:88px;height:88px;display:grid;place-items:center;background:linear-gradient(145deg,#32694a,#193d2d);border:1px solid #efb85c40;border-radius:29px;box-shadow:0 14px 40px #173e2a68;color:var(--accent)}
.symbol svg{width:45px;height:45px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.status{display:inline-flex;align-items:center;gap:7px;margin:0 auto 14px;color:var(--muted);font-size:12.5px;font-weight:650;letter-spacing:.15px}
.dot{width:7px;height:7px;border-radius:50%;background:#f6ad79;box-shadow:0 0 9px #f6ad7960}
h1{font-size:25px;line-height:1.2;letter-spacing:-.65px;margin:0 0 13px;font-weight:790}
p{color:var(--muted);font-size:15px;line-height:1.55;margin:0 auto 27px;max-width:290px}
button{display:flex;gap:10px;align-items:center;justify-content:center;width:100%;min-height:51px;border:1px solid #fae3aa34;border-radius:17px;padding:12px 16px;background:linear-gradient(145deg,#efb85c,#ffe6a9);color:#1d2419;box-shadow:0 7px 24px #efb85c30;font:700 15px system-ui,-apple-system,sans-serif;cursor:pointer;transition:transform .15s,opacity .15s}
button svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
button:active{transform:scale(.98)}
button:disabled{opacity:.74;cursor:wait}
button:focus-visible{outline:3px solid #fff;outline-offset:4px}
button[aria-busy=true] svg{animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.note{color:#a9bfae;font-size:12px;min-height:18px;margin:16px 0 0;line-height:1.4}
footer{font-size:12px;color:#91a794;text-align:center;letter-spacing:.3px}
@media(max-height:600px){main{padding:20px 0}.card{padding:22px 22px 20px}.symbol{width:66px;height:66px;margin-bottom:14px;border-radius:22px}.symbol svg{width:35px;height:35px}p{margin-bottom:19px}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001s!important;transition:none!important}}
</style>
</head>
<body>
<header><img class="logo" src="data:image/png;base64,${offlineLogo}" alt=""><span>ArevChat</span></header>
<main><section class="card" aria-labelledby="title">
<div class="symbol" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M5 17a30 30 0 0 1 10-5m8-2a30 30 0 0 1 20 7M12 24a21 21 0 0 1 10-5m9 1a22 22 0 0 1 5 4M19 31a8 8 0 0 1 10 0M24 38h.02M7 7l34 34"/></svg></div>
<div class="status"><span class="dot"></span><span id="status">Connection interrupted</span></div>
<h1 id="title">Could not connect</h1>
<p id="description">Check your internet connection. ArevChat will open automatically when the connection is restored.</p>
<button type="button" id="retry" aria-busy="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg><span id="retryText">Try again</span></button>
<div class="note" id="note" role="status" aria-live="polite"></div>
<noscript><p><a href="">Try again</a></p></noscript>
</section></main>
<footer>ArevChat</footer>
<script>
(function(){
 var preferred='';try{preferred=localStorage.getItem('psLang2')||''}catch(e){}
 var copies={
 en:{offline:'No connection',online:'Connection interrupted',title:'Could not connect',description:'Check your internet connection. ArevChat will open automatically when the connection is restored.',retry:'Try again',checking:'Connecting…',failed:'Still unable to connect.'},
 ru:{offline:'Нет соединения',online:'Связь прервана',title:'Не удалось подключиться',description:'Проверь подключение к интернету. ArevChat откроется автоматически, когда связь восстановится.',retry:'Повторить',checking:'Подключаемся…',failed:'Пока не удалось подключиться.'},
 hy:{offline:'Կապ չկա',online:'Կապն ընդհատվել է',title:'Չհաջողվեց միանալ',description:'Ստուգեք ինտերնետ կապը։ ArevChat-ը կբացվի ավտոմատ, երբ կապը վերականգնվի։',retry:'Կրկին փորձել',checking:'Միանում ենք…',failed:'Դեռ չի հաջողվում միանալ։'},
 el:{offline:'Δεν υπάρχει σύνδεση',online:'Η σύνδεση διακόπηκε',title:'Αδυναμία σύνδεσης',description:'Ελέγξτε τη σύνδεση στο διαδίκτυο. Το ArevChat θα ανοίξει αυτόματα όταν αποκατασταθεί η σύνδεση.',retry:'Δοκιμή ξανά',checking:'Σύνδεση…',failed:'Δεν είναι ακόμη δυνατή η σύνδεση.'},
 ar:{offline:'لا يوجد اتصال',online:'انقطع الاتصال',title:'تعذر الاتصال',description:'تحقق من اتصال الإنترنت. سيفتح ArevChat تلقائيًا عند استعادة الاتصال.',retry:'حاول مجددًا',checking:'جارٍ الاتصال…',failed:'لا يزال الاتصال غير ممكن.'}
 };
 var locale=Object.hasOwn(copies,preferred)?preferred:'en';document.documentElement.lang=locale;document.documentElement.dir=locale==='ar'?'rtl':'ltr';var copy=copies[locale];
 var status=document.getElementById('status'),button=document.getElementById('retry'),label=document.getElementById('retryText'),note=document.getElementById('note');
 document.getElementById('title').textContent=copy.title;
 document.getElementById('description').textContent=copy.description;
 label.textContent=copy.retry;
 function updateStatus(){status.textContent=navigator.onLine===false?copy.offline:copy.online}
 updateStatus();
 var checking=false;
 async function retry(manual){
  if(checking||(!manual&&(navigator.onLine===false||document.hidden)))return;
  checking=true;button.disabled=true;button.setAttribute('aria-busy','true');label.textContent=copy.checking;
  if(manual)note.textContent='';
  var c=new AbortController(),timer=setTimeout(function(){c.abort()},6500);
  try{
   var u=new URL(location.href);u.hash='';u.searchParams.set('_reconnect',String(Date.now()));
   var r=await fetch(u.href,{method:'HEAD',cache:'no-store',credentials:'same-origin',signal:c.signal});
   if(r.ok){location.reload();return}
  }catch(e){}finally{
   clearTimeout(timer);checking=false;button.disabled=false;button.setAttribute('aria-busy','false');label.textContent=copy.retry;
  }
  updateStatus();if(manual)note.textContent=copy.failed;
 }
 button.addEventListener('click',function(){retry(true)});
 addEventListener('online',function(){updateStatus();retry(false)});
 addEventListener('offline',updateStatus);
 document.addEventListener('visibilitychange',function(){if(!document.hidden)retry(false)});
 setTimeout(function(){retry(false)},2000);
 setInterval(function(){retry(false)},20000);
})();
</script>
</body></html>`;
const offlineResponse=()=>new Response(offlinePage,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'"}});
// Cache the immutable public application shell only. Never cache API, auth,
// chat/media responses, user-specific navigations or cross-origin resources.
const SHELL_PREFIX='arev-shell:'+app.pathname+':';
const SHELL_CACHE=SHELL_PREFIX+'270-messenger';
const SHELL_URL=new URL('index.html',app).href;
const SHELL_FILES=[
 "js/locale-complete.js?v=server-notice-269",
 "manifest.webmanifest?v=2",
 "assets/icons/arevchat-launch-round.png",
 "js/altcha-3.9.0.js?v=144-web1",
 "js/vivo-original-report.js?v=original-vivo-1",
 "js/report.js?v=original-vivo-1",
 "js/signup-consent.js?v=228",
 "js/vivo-persistent-session.js?v=270-atomic-renewal",
 "js/vivo-auth.js?v=270-messenger",
 "js/about.css?v=150",
 "js/directory.css?v=218-messenger",
 "js/about.js?v=150",
 "js/startup.js?v=196-web-no-splash",
 "js/instant-tap.js?v=144-web1",
 "js/peerjs.js?v=144-web1",
 "js/chat-history.js?v=original-vivo-1",
 "js/media-target.js?v=203-media-recording",
 "js/account-sync.js?v=169-account",
 "js/history-transfer.js?v=166-drive",
 "js/account-status.js?v=217-messenger",
 "js/account-reuse.js?v=144-web1",
 "js/app-release.js?build=169",
 "js/sent-sound.js?v=153",
 "js/linked-text.js?v=166-drive",
 "js/full-backup.js?v=original-vivo-1",
 "js/device-auth.js?v=229-messenger",
 "js/directory.js?v=218-messenger",
 "js/vivo-device-vault.js?v=270-messenger",
 "js/vivo-transport.js?v=270-messenger",
 "js/vivo-original-chat.js?v=270-messenger",
 "js/vivo-original-settings.js?v=209-profile-rewards",
 "js/vivo-tab-sync.js?v=270-messenger",
 "js/vivo-original-bindings.js?v=270-messenger",
 "js/emoji-picker.js?v=270-messenger",
 "js/emoji-data.json?v=18.0",
 "js/vivo-original-gifts.js?v=210-ticket-confirmation",
 "js/vivo-original-stories.js?v=original-vivo-1",
 "js/vivo-original-favorites.js?v=215-local-history",
 "js/vivo-original-backup.js?v=212-chat-data",
 "js/vivo-original-backup-ui.js?v=231-messenger",
 "js/vivo-original-push.js?v=original-vivo-1",
 "js/aurora.css?v=270-messenger",
 "assets/icons/arevchat-pwa-192.png",
 "assets/icons/arevchat-pwa-512.png",
 "assets/audio/arev-ringback.mp3",
 "web-call-push/binding-store.js",
 "web-call-push/call-events.js",
 "web-call-push/client.mjs",
 "web-call-push/firebase-config.js"
];
const SHELL_ASSETS=new Set(SHELL_FILES.map(path=>new URL(path,app).href));
const offlineClients=new Set();
const isOffline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
async function shellFetch(url){
 const r=await fetch(url,{cache:'reload',credentials:'omit',redirect:'error'});
 if(!r.ok||r.type==='opaque'||r.type==='opaqueredirect'||r.redirected)throw Error('Missing public app asset');
 return r;
}
async function prepareShell(){
 const cache=await caches.open(SHELL_CACHE);
 try{
  // Each release has its own complete cached bundle. A half-downloaded update
  // never replaces a working older cache or activates a broken worker.
  const urls=[SHELL_URL,...SHELL_ASSETS];
  for(let i=0;i<urls.length;i+=6){
   const group=urls.slice(i,i+6);
   const responses=await Promise.all(group.map(shellFetch));
   await Promise.all(group.map((url,j)=>cache.put(url,responses[j])));
  }
 }catch(error){await caches.delete(SHELL_CACHE);throw error}
}
self.addEventListener('install',event=>event.waitUntil(prepareShell().then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if((name.startsWith(SHELL_PREFIX)||name.startsWith('arev-main-shell-'))&&name!==SHELL_CACHE)await caches.delete(name);
 await self.clients.claim();
})()));
async function cachedShell(url){try{return await (await caches.open(SHELL_CACHE)).match(url)}catch(_){return undefined}}
async function network(request,timeout){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
 try{return await fetch(request,{signal:ctrl.signal})}finally{clearTimeout(timer)}
}
async function openMessenger(event){
 const client=event.resultingClientId||event.clientId;
 if(client)offlineClients.delete(client);
 // If the device is online, always request the current web build.
 if(!isOffline())try{const r=await network(event.request,4500);if(r.status<500)return r}catch(_){}
 const saved=await cachedShell(SHELL_URL);
 if(saved){if(client){if(offlineClients.size>=64)offlineClients.delete(offlineClients.values().next().value);offlineClients.add(client)}return saved}
 // First-ever offline load can't render code which was never downloaded.
 // This is the only case where a connection screen is necessary.
 return offlineResponse();
}
async function loadAsset(event,url){
 const cached=await cachedShell(url);
 if(cached&&(isOffline()||offlineClients.has(event.clientId)))return cached;
 try{const response=await network(event.request,2500);if(response.ok||!cached)return response}catch(error){if(!cached)throw error}
 return cached;
}
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 if(url.origin!==app.origin)return;
 if(event.request.mode==='navigate'){
  if(url.pathname===app.pathname||url.pathname===app.pathname+'index.html')event.respondWith(openMessenger(event));
  return;
 }
 // Exact URL allowlist (including versions), and never media or arbitrary requests.
 if(SHELL_ASSETS.has(url.href))event.respondWith(loadAsset(event,url.href));
});
// Only the selected locale is persisted locally for notifications while the page is closed.
const LOCALE_CACHE='arev-ui-locale-v1',LOCALE_KEY=new URL('__arev_ui_locale__',app).href;
const pushWords={
 en:['Incoming call. Open ArevChat.','New message. Open ArevChat.'],
 ru:['Входящий звонок. Откройте ArevChat.','Новое сообщение. Откройте ArevChat.'],
 hy:['Մուտքային զանգ։ Բացեք ArevChat-ը։','Նոր հաղորդագրություն։ Բացեք ArevChat-ը։'],
 el:['Εισερχόμενη κλήση. Ανοίξτε το ArevChat.','Νέο μήνυμα. Ανοίξτε το ArevChat.'],
 ar:['مكالمة واردة. افتح ArevChat.','رسالة جديدة. افتح ArevChat.']
};
self.addEventListener('message',event=>{
 const d=event.data;if(d?.type!=='arev-ui-locale'||!Object.hasOwn(pushWords,d.locale))return;
 try{if(new URL(event.source.url).origin!==app.origin)return}catch(_){return}
 event.waitUntil(caches.open(LOCALE_CACHE).then(c=>c.put(LOCALE_KEY,new Response(d.locale))).catch(()=>{}));
});
async function pushLanguage(){try{const r=await (await caches.open(LOCALE_CACHE)).match(LOCALE_KEY),l=await r?.text();return Object.hasOwn(pushWords,l)?l:'en'}catch(_){return 'en'}}
self.addEventListener('push',event=>{
 let p={};try{p=event.data?.json()||{}}catch(_){}
 const isCall=p.kind==='call';
 event.waitUntil((async()=>{const l=await pushLanguage(),body=pushWords[l][isCall?0:1];await self.registration.showNotification('ArevChat',{body,icon,badge:icon,tag:isCall?'arev-call':'arev-message',renotify:isCall})})());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  for(const client of await self.clients.matchAll({type:'window'})){
   const url=new URL(client.url);
   if(url.origin===app.origin&&(url.pathname===app.pathname||url.pathname===app.pathname+'index.html')){client.postMessage({type:'arev-vivo-wake'});return client.focus()}
  }
  await self.clients.openWindow(app.href)
 })());
});
