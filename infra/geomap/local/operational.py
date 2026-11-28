"""Local operational identity and allowlisted metrics. No network transport."""
import os
import uuid
from pathlib import Path


def device_identity(directory=None):
    root=Path(directory) if directory is not None else Path(os.environ.get('LOCALAPPDATA',str(Path.home()/'.local'/'share')))/'MBA-GeoMap'
    root.mkdir(parents=True,exist_ok=True)
    path=root/'device-id'
    try:
        fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    except FileExistsError:
        return str(uuid.UUID(path.read_text().strip()))
    value=str(uuid.uuid4())
    with os.fdopen(fd,'w') as stream:
        stream.write(value)
    return value


def operational_snapshot(value):
    # Explicit construction prevents filenames, locations, projects, GPS,
    # account names and credentials leaking through arbitrary nested data.
    memory=value.get('memory')
    return {'kind':'geomap-operational-status','schemaVersion':1,
            'deviceId':value['deviceId'],'observedAt':value['observedAt'],
            'agentVersion':value['agentVersion'],'cpuPercent':value.get('cpuPercent'),
            'memoryAvailableBytes':memory['FreePhysicalMemory']*1024 if memory else None,
            'diskFreeBytes':value['diskFreeBytes'],
            'engine':value['node']['engine'],'engineVersion':value['node']['engineVersion'],
            'tasksActiveOrQueued':value['node']['taskQueueCount'],
            'maxParallelTasks':value['node']['maxParallelTasks']}
