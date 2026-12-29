import ipaddress
import os
import socket
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/system", tags=["System"])


class LanInfoResponse(BaseModel):
    lan_ip: str
    is_private: bool


def _is_private_ipv4(ip_str: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip_str)
        return addr.version == 4 and addr.is_private and not addr.is_loopback
    except ValueError:
        return False


def _detect_lan_ip() -> str:
    """Detect the host's primary outbound LAN IPv4 address without sending packets."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        # UDP connect only queries the OS routing table; no packets are transmitted.
        sock.connect(("10.255.255.255", 1))
        ip_addr = sock.getsockname()[0]
        if ip_addr and not ip_addr.startswith("127."):
            return ip_addr
    except OSError:
        pass
    finally:
        sock.close()

    try:
        hostname_ip = socket.gethostbyname(socket.gethostname())
        if hostname_ip and not hostname_ip.startswith("127."):
            return hostname_ip
    except OSError:
        pass

    return "127.0.0.1"


@router.get("/lan-info", response_model=LanInfoResponse)
def get_lan_info():
    """Return the LAN IPv4 address used to build mobile-accessible QR links."""
    override_ip = os.getenv("LAN_HOST_IP", "").strip()
    lan_ip = override_ip if override_ip else _detect_lan_ip()
    return LanInfoResponse(
        lan_ip=lan_ip,
        is_private=_is_private_ipv4(lan_ip),
    )
